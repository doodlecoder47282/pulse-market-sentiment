// The chart header's price is the close of the last bar the chart drew, and its change is measured from the
// session before that bar. Before the open, after the close and on a weekend that is the last regular
// session's price, while the page header shows the latest quote (pre-market or after-hours). The two were
// shown the same way (737.65 beside 732.12 at 6:51 AM ET on 2026-12-01). This note says which one this is.

import { etDayTimeLabel } from "./etTime";

/** A bar this recent is the current price; older than this the header says when the bar is from. */
export const CHART_PRICE_FRESH_MS = 20 * 60_000;

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });

/**
 * A short note for the chart header, or null when the last bar is current.
 * `lastBarSec`: start time of the last bar (epoch seconds). `interval`: "5m", "60m", "1d", "1wk" ...
 */
export function chartPriceNote(lastBarSec: number | null | undefined, interval: string, nowMs: number): string | null {
  if (lastBarSec == null || !Number.isFinite(lastBarSec) || lastBarSec <= 0) return null;
  const ms = lastBarSec * 1000;
  const m = /^(\d+)m$/.exec(interval);
  if (m) {
    // A bar is stamped at its start: it is current until its own length plus the margin has passed.
    if (nowMs - ms <= Number(m[1]) * 60_000 + CHART_PRICE_FRESH_MS) return null;
    return `last chart bar: ${etDayTimeLabel(ms)}`;
  }
  // A weekly bar is stamped at the start of its week and a monthly bar on the 1st, while its close is the
  // latest day's: the stamp is not the day the price is from, so those charts carry no note.
  if (interval !== "1d") return null;
  // A daily bar is stamped near midnight; +12 h keeps the stamp on its own day.
  const day = DAY.format(new Date(ms + 12 * 60 * 60_000));
  if (day === DAY.format(new Date(nowMs))) return null;
  return `last chart bar: ${day}`;
}
