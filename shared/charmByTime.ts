// shared/charmByTime.ts
//
// Time decay by time of day for today's S&P 500 options (master list V21): as the hours pass, an option's delta moves
// even with the price standing still, and a dealer who keeps a hedge has to move it too. This says how large that
// modelled hedging is in each hour of the session, and which way it leans.
//
// The figures are worked out on the server (server/charmByTime.ts) from the same contracts, weights, volatility and
// clock as the 0DTE map. This file holds the shape, the hours and the words. Pure, no I/O. It describes a model; no
// line here says what to do.

import { etTime } from "./etTime";
import { sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";

/** One stretch of the session: the modelled hedging in it, in dollars of the index. Above zero leans up, below zero down. */
export interface CharmWindow { fromMs: number; toMs: number; flow: number }
export interface CharmByTime {
  /** The session the hours belong to ("2026-12-28"). */
  day: string;
  windows: CharmWindow[];
  /** The sum of the windows: from the first one to the close. */
  total: number;
  /** Contracts lines counted, and those left out for want of a usable volatility. */
  counted: number;
  leftOut: number;
}

const HOUR = 3_600_000;
/** A first stretch shorter than this joins the hour after it. */
export const CHARM_MIN_WINDOW_MS = 15 * 60_000;

/**
 * The stretches to the close: from `startMs` (now, or the open when the session has not started) to each whole hour and
 * then the close. Whole hours are the same instants in Eastern time and in UTC.
 */
export function charmMarks(startMs: number, closeMs: number): number[] {
  if (!(closeMs > startMs)) return [];
  const marks = [startMs];
  for (let t = (Math.floor(startMs / HOUR) + 1) * HOUR; t < closeMs; t += HOUR) if (t - startMs >= CHARM_MIN_WINDOW_MS) marks.push(t);
  marks.push(closeMs);
  return marks;
}

/** "$1.2B", "$340M", "$5M", "under $1M". */
export function charmMoney(x: number): string {
  const a = Math.abs(x);
  return a >= 999.5e6 ? `$${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `$${Math.round(a / 1e6)}M` : "under $1M";
}
const way = (x: number) => (x > 0 ? "up" : "down");
const span = (w: CharmWindow) => `${etTime(w.fromMs)} to ${etTime(w.toMs)}`;

/** The stretch with the largest hedging, whichever way it leans; the earlier one on a tie. */
export function charmPeak(c: CharmByTime): CharmWindow | null {
  return c.windows.reduce<CharmWindow | null>((m, w) => (!m || Math.abs(w.flow) > Math.abs(m.flow) ? w : m), null);
}

/** From when the sum runs: "from the open to the close" while the hours start at the open, else "to the close". */
const stretch = (c: CharmByTime): string => (c.windows[0].fromMs === sessionOpenMs(c.day) ? "from the open to the close" : "to the close");

/** The one line: "Time-decay hedging leans up $1.2B to the close, most 3:00 PM to 4:00 PM ET". */
export function charmShortLine(c: CharmByTime | null | undefined): string {
  const peak = c ? charmPeak(c) : null;
  if (!c || !peak) return "Time-decay hedging: not read";
  if (Math.abs(c.total) < 1e6 && Math.abs(peak.flow) < 1e6) return `Time-decay hedging: under $1M ${stretch(c)}`;
  // The largest hour can lean the other way from the sum: then both are said.
  const other = Math.sign(peak.flow) !== Math.sign(c.total) && Math.abs(c.total) >= 1e6;
  return `Time-decay hedging leans ${way(c.total)} ${charmMoney(c.total)} ${stretch(c)}, ${other ? `largest hour ${way(peak.flow)}` : "most"} ${span(peak)} ET`;
}

/** Each stretch as a line: "10:00 AM to 11:00 AM: up $120M". */
export const charmWindowLines = (c: CharmByTime): string[] => c.windows.map((w) => `${span(w)}: ${Math.abs(w.flow) < 1e6 ? "under $1M" : `${way(w.flow)} ${charmMoney(w.flow)}`}`);

export const CHARM_WHAT = "As the session passes, an option's delta moves even if the price does not. A dealer who keeps a hedge moves it by the same amount. This is that modelled amount for each hour, in dollars of the index: up means the hedging adds to a rise, down means it adds to a fall.";
export const CHARM_LIMITS = "A model, not measured flow and not a forecast. It holds the price and the volatility where they are now, and it assumes dealers are long the calls and short the puts, as the 0DTE map does. The price moving changes these figures by more than the clock does.";
export const charmBasis = (c: CharmByTime): string => `Counted on ${c.counted.toLocaleString("en-US")} contract lines within 3% of the price, the ${fullDate(c.day)} expiry only, with the 0DTE map's own weights and volatility${c.leftOut ? `; ${c.leftOut.toLocaleString("en-US")} left out for want of a usable volatility` : ""}.`;

/** What the line shows: the hours, or why there are none. `hours` keeps a finished session's figures for the tap. */
export type CharmState =
  | { kind: "ok"; hours: CharmByTime }
  | { kind: "reading" }
  | { kind: "not-read"; reason: string }
  | { kind: "no-hours"; day: string; hours: CharmByTime | null };

export interface CharmMap { expiry: string; dataState: string; charmByTime?: CharmByTime | null }

/**
 * A map that failed, a map with no price in it, a session with no hour left and a server that does not send the hours
 * are four different things, and none of them is a blank space.
 */
export function charmState(m: CharmMap | null | undefined, failed: boolean, nowMs: number, failedWhy: string | null = null): CharmState {
  if (!m) return failed ? { kind: "not-read", reason: `the 0DTE map could not be read${failedWhy ? ` (${failedWhy})` : ""}` } : { kind: "reading" };
  const c = m.charmByTime ?? null, day = c?.day ?? m.expiry, close = sessionCloseMs(day);
  if (close != null && nowMs >= close) return { kind: "no-hours", day, hours: c };
  if (c && c.windows.length) return { kind: "ok", hours: c };
  if (m.dataState === "no_gex") return { kind: "not-read", reason: "the 0DTE map is not priced: the chain sent no usable volatility" };
  if (m.charmByTime === undefined) return { kind: "not-read", reason: "this server does not send the hours yet" };
  if (close == null) return { kind: "not-read", reason: `the session hours of ${fullDate(day)} are not known` };
  return { kind: "not-read", reason: "no contract near the price had a usable volatility" };
}

/** The line for a state with no hours to show. */
export const charmNoLine = (s: Exclude<CharmState, { kind: "ok" }>): string =>
  s.kind === "reading" ? "Time-decay hedging: reading the 0DTE map"
    : s.kind === "no-hours" ? `Time-decay hedging: no session hours left on ${fullDate(s.day)}`
    : "Time-decay hedging: not read";
