// Which stock session is trading at a given moment, now that U.S. stocks trade about 23 hours a day,
// five days a week (Nasdaq and NYSE Arca, from Sunday 2026-12-06, 9:00 PM ET). Pure.
//
// The exchanges' published schedule, Eastern time:
//   overnight   9:00 PM to 4:00 AM   (new)
//   early       4:00 AM to 9:30 AM
//   regular     9:30 AM to 4:00 PM   (1:00 PM on a half day)
//   late        4:00 PM to 8:00 PM
//   pause       8:00 PM to 9:00 PM, Monday to Thursday
// The week starts 9:00 PM Sunday and ends 8:00 PM Friday. On a holiday there is no trading until
// 9:00 PM that evening, so an overnight session runs on an evening only when the NEXT calendar day is a
// trading day. A trade from 9:00 PM to midnight carries the next day's trade date.
//
// What does not change: listed options keep their regular hours, and the 4:00 PM close is still the
// official close. So every options reading on this desk (gamma, flow, the projection's width) is from
// the last regular session while stocks trade overnight.
//
// Not confirmed here: the late session's end on a half day (the desk keeps its existing four hours
// after the close), and whether the quote feed carries overnight trades.

import { addDays, etClock, etDate, isTradingDay, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";

export type StockSessionState = "regular" | "early" | "late" | "overnight" | "pause" | "closed";

export interface StockSession {
  state: StockSessionState;
  /** The trade date a stock trade made now carries; null when nothing is trading. */
  tradeDate: string | null;
  /** Short chip text for the header. */
  chip: string;
  line: string;
}

const OVERNIGHT_START_MIN = 21 * 60, OVERNIGHT_END_MIN = 4 * 60, LATE_END_MIN = 20 * 60;
const OPTIONS = "Options are closed until 9:30 AM ET, so every options reading here is from the last regular close.";

export function stockSessionAt(nowMs: number = Date.now()): StockSession {
  const day = etDate(nowMs), c = etClock(nowMs), m = c.hh * 60 + c.mm;
  const trading = isTradingDay(day), nextTrading = isTradingDay(addDays(day, 1));
  if (m >= OVERNIGHT_START_MIN && nextTrading) {
    const td = addDays(day, 1);
    return { state: "overnight", tradeDate: td, chip: "OVERNIGHT", line: `Stocks are trading in the overnight session (9:00 PM to 4:00 AM ET); a trade now carries the trade date ${fullDate(td)}. ${OPTIONS}` };
  }
  if (trading) {
    const open = sessionOpenMs(day), close = sessionCloseMs(day);
    if (m < OVERNIGHT_END_MIN) return { state: "overnight", tradeDate: day, chip: "OVERNIGHT", line: `Stocks are trading in the overnight session (9:00 PM to 4:00 AM ET). ${OPTIONS}` };
    if (open != null && nowMs < open) return { state: "early", tradeDate: day, chip: "PRE-MKT", line: `Stocks are trading in the early session (4:00 AM to 9:30 AM ET). ${OPTIONS}` };
    if (open != null && close != null && nowMs < close) return { state: "regular", tradeDate: day, chip: "OPEN", line: "The regular session is open: stocks and options are both trading." };
    // The late session: to 8:00 PM on a full day; the desk keeps its existing four hours after an early close.
    if (close != null && nowMs < close + 4 * 3_600_000 && m < LATE_END_MIN) return { state: "late", tradeDate: day, chip: "AFTER-HRS", line: "Stocks are trading in the late session (4:00 PM to 8:00 PM ET). Options closed with the regular session, so every options reading here is from that close." };
    if (m >= LATE_END_MIN && m < OVERNIGHT_START_MIN && nextTrading) return { state: "pause", tradeDate: null, chip: "PAUSE", line: "Stocks are in the daily one-hour pause (8:00 PM to 9:00 PM ET). Overnight trading starts at 9:00 PM ET." };
  }
  return { state: "closed", tradeDate: null, chip: "CLOSED", line: nextTrading ? "Stocks are closed. Overnight trading starts at 9:00 PM ET." : "Stocks are closed." };
}
