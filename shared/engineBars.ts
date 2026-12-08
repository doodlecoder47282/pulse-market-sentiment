// shared/engineBars.ts
//
// Cleaning of the daily bars the price physics engine reads (server/engineHistory.ts). A bar whose prices are
// not all positive, or whose high and low do not contain its open and close, is dropped, never repaired (the
// rule `cleanCandles` states for the Majors model). One bar per New York date; nothing after the last
// settled session. Pure, no I/O.

import { etDate } from "./exchangeCalendar";
import { dailyBarEtDate } from "./macroCalendar";
import type { EngineBar } from "./engineTypes";

export interface RawCandle { datetime: number; open: number; high: number; low: number; close: number; volume?: number }

/** Keep only well-formed settled bars, one per New York date, oldest first. */
export function cleanBars(candles: ReadonlyArray<RawCandle>, through: string): EngineBar[] {
  const byDate = new Map<string, EngineBar>();
  for (const c of candles) {
    const ok = [c.open, c.high, c.low, c.close].every((x) => typeof x === "number" && Number.isFinite(x) && x > 0)
      && c.high >= Math.max(c.open, c.close) - 1e-9 && c.low <= Math.min(c.open, c.close) + 1e-9;
    if (!ok || typeof c.datetime !== "number") continue;
    const date = dailyBarEtDate(c.datetime, etDate);
    if (date > through) continue;
    byDate.set(date, { date, open: c.open, high: c.high, low: c.low, close: c.close, volume: typeof c.volume === "number" && c.volume > 0 ? c.volume : null });
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
