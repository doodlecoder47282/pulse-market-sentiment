// shared/flowChart.ts
//
// The call and put volume chart at a glance (master list S10): the session in half hours, calls up and puts down on one
// scale, ending at the close. Built from the running day totals the desk samples (server/flow.ts, about once a minute):
// a half hour's bar is what the totals rose by inside it. Pure.
import { etDate, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { etTime } from "./etTime";

export interface VolSample { t: number; callVolume: number; putVolume: number }
export interface HalfHour { startMs: number; endMs: number; calls: number; puts: number; /** false: no read of the totals fell in it. */ read: boolean }
export interface Glance {
  bars: HalfHour[];
  /** The day's totals at the last read, untimed volume included. */
  calls: number; puts: number;
  /** Calls' share of the two, whole percent; null when nothing traded. */
  callPct: number | null;
  fromMs: number;
  /** Volume with no known half hour, in no bar: traded before the first read, or across a stretch that was not read. */
  untimed: number;
  busiest: HalfHour | null;
  max: number;
}
export const BAR_MS = 30 * 60_000;

export function glanceFlow(series: readonly VolSample[]): Glance | null {
  if (!series.length) return null;
  const day = etDate(series[series.length - 1].t * 1000), open = sessionOpenMs(day), close = sessionCloseMs(day);
  if (open == null || close == null) return null;
  const s = series.filter((x) => x.t * 1000 >= open && x.t * 1000 <= close + 5 * 60_000).slice().sort((a, b) => a.t - b.t);
  if (s.length < 2) return null;
  const bars: HalfHour[] = [];
  for (let t = open; t < close; t += BAR_MS) bars.push({ startMs: t, endMs: Math.min(close, t + BAR_MS), calls: 0, puts: 0, read: false });
  const at = (ms: number) => bars[Math.min(bars.length - 1, Math.max(0, Math.floor((ms - open) / BAR_MS)))];
  at(s[0].t * 1000).read = true;
  let c = s[0].callVolume, p = s[0].putVolume, from = s[0].t * 1000, untimed = c + p;
  for (const x of s.slice(1)) {
    const ms = x.t * 1000, b = at(ms - 1);
    b.read = true;
    // More than one bar since the last read: what traded in between cannot be placed.
    const gap = ms - from > BAR_MS || bars.indexOf(b) - bars.indexOf(at(from)) > 1;
    from = ms;
    if (gap) { untimed += Math.max(0, x.callVolume - c) + Math.max(0, x.putVolume - p); c = Math.max(c, x.callVolume); p = Math.max(p, x.putVolume); continue; }
    // The day's totals only rise; a lower read is an older view of the same chain.
    if (x.callVolume > c) { b.calls += x.callVolume - c; c = x.callVolume; }
    if (x.putVolume > p) { b.puts += x.putVolume - p; p = x.putVolume; }
  }
  const calls = c, puts = p, total = calls + puts;
  const busiest = bars.reduce<HalfHour | null>((m, b) => (b.calls + b.puts > (m ? m.calls + m.puts : 0) ? b : m), null);
  return { bars, calls, puts, callPct: total > 0 ? Math.round((calls / total) * 100) : null, fromMs: s[0].t * 1000, untimed, busiest, max: Math.max(1, ...bars.map((b) => Math.max(b.calls, b.puts))) };
}

export function shortVol(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}K`;
  return String(Math.round(v));
}
/** "10:00 AM to 10:30 AM: calls 120K, puts 80K". */
export function barLine(b: HalfHour): string {
  return `${etTime(b.startMs)} to ${etTime(b.endMs)}: ${b.read ? `calls ${shortVol(b.calls)}, puts ${shortVol(b.puts)}` : "not read"}`;
}
/** The line under the chart when no bar is picked. */
export function glanceLine(g: Glance): string {
  return g.busiest ? `Busiest: ${barLine(g.busiest)}` : "No volume could be placed in a half hour.";
}
/** Said under the chart when a real part of the day's volume is in no bar. */
export function untimedLine(g: Glance): string | null {
  return g.untimed >= 0.05 * (g.calls + g.puts) && g.untimed > 0 ? `${shortVol(g.untimed)} traded while not read: in the totals, in no bar.` : null;
}
export const GLANCE_NOTES = [
  "Each bar is what Schwab's running day totals rose by in that half hour, SPY, QQQ or IWM contracts up to 7 days from expiry. Calls are drawn up, puts down, on one scale; the chart ends at the close. Volume from before the first read, or from a stretch that was not read, is in the totals and in no bar.",
  "More calls than puts is a share of volume, not a lean: a total does not say who traded, or whether positions were opened or closed.",
];
