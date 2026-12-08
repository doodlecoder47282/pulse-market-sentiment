// shared/fractalLevels.ts
//
// The levels the nested-horizon Models chart adds to the option levels (owner, 2026-12-07: "pivots to
// calculate a more precise visual for our path"): classic floor pivots of the prior day, week or month,
// recent highs and lows, and unusual-volume areas. Each is a price the route may turn at; none is a forecast.
// Pure: the bars and areas come in from server/modelFractal.ts.

import { periodPivots, type PivotDayBar, type PivotPeriod } from "./floorPivots";
import type { FractalView } from "./modelFractal";

export interface FractalLevel { kind: string; price: number; group: "pivot" | "recent" | "area"; band?: { low: number; high: number } }

const PERIOD_WORD: Record<PivotPeriod, string> = { day: "DAY", week: "WEEK", month: "MONTH" };
const PIVOT_KEYS = ["p", "r1", "s1", "r2", "s2"] as const;
const PIVOT_WORD: Record<(typeof PIVOT_KEYS)[number], string> = { p: "PIVOT", r1: "R1", s1: "S1", r2: "R2", s2: "S2" };
const RECENT_WORD: Record<string, string> = {
  pdh: "PRIOR-DAY HIGH", pdl: "PRIOR-DAY LOW", pwh: "PRIOR-WEEK HIGH", pwl: "PRIOR-WEEK LOW",
  pmh: "PRIOR-MONTH HIGH", pml: "PRIOR-MONTH LOW", h20: "20-SESSION HIGH", l20: "20-SESSION LOW",
};
export const AREA_TAG = "UNUSUAL-VOLUME AREA";

/** Which pivots and recent highs and lows each view draws: its own period (the 3-month view uses the month's). */
export const VIEW_PIVOT_PERIOD: Record<FractalView, PivotPeriod> = { daily: "day", weekly: "week", monthly: "month", quarterly: "month" };
export const VIEW_RECENT: Record<FractalView, string[]> = { daily: ["pdh", "pdl"], weekly: ["pwh", "pwl"], monthly: ["pmh", "pml"], quarterly: ["pmh", "pml", "h20", "l20"] };

/** The tag drawn for a fractal level kind ("WEEK R1", "PRIOR-DAY HIGH", "UNUSUAL-VOLUME AREA"), or null for any other kind. */
export function fractalTag(kind: string): string | null {
  const [g, a, b] = String(kind).split(":");
  if (g === "pivot" && a in PERIOD_WORD && b in PIVOT_WORD) return `${PERIOD_WORD[a as PivotPeriod]} ${PIVOT_WORD[b as keyof typeof PIVOT_WORD]}`;
  if (g === "recent" && RECENT_WORD[a]) return RECENT_WORD[a];
  if (g === "area") return AREA_TAG;
  return null;
}

/** One sentence on what the level means, for the legend and the definition sheet. */
export function fractalMeans(kind: string): string | null {
  const [g, a, b] = String(kind).split(":");
  if (g === "pivot") {
    const per = a === "day" ? "session" : a;
    if (b === "p") return `The prior ${per}'s high, low and close averaged: a middle price chart readers watch.`;
    return `A classic floor-trader level from the prior ${per}'s high, low and close, ${b.startsWith("r") ? "above" : "below"} the pivot.`;
  }
  if (g === "recent") return `${RECENT_WORD[a] ? RECENT_WORD[a].toLowerCase().replace(/^./, (c) => c.toUpperCase()) : "A recent extreme"}: a price the index actually traded at, from completed daily bars.`;
  if (g === "area") return "A price band where far more shares than usual changed hands.";
  return null;
}

const MONTH_DAYS = (d: string) => d.slice(0, 7);
const mondayOf = (iso: string) => { const ms = Date.parse(`${iso}T12:00:00Z`); return new Date(ms - ((new Date(ms).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10); };

/** Recent highs and lows from completed daily bars (before `todayEt`). */
export function recentLevels(bars: readonly PivotDayBar[], todayEt: string, keys: readonly string[]): FractalLevel[] {
  const done = bars.filter((b) => b.date < todayEt && b.high > 0 && b.low > 0).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!done.length) return [];
  const out: FractalLevel[] = [];
  const add = (k: string, price: number | null | undefined) => { if (keys.includes(k) && price != null && Number.isFinite(price)) out.push({ kind: `recent:${k}`, price, group: "recent" }); };
  const last = done[done.length - 1];
  add("pdh", last.high); add("pdl", last.low);
  const thisMon = mondayOf(todayEt);
  const prevMon = mondayOf(new Date(Date.parse(`${thisMon}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10));
  const pw = done.filter((b) => b.date >= prevMon && b.date < thisMon);
  if (pw.length) { add("pwh", Math.max(...pw.map((b) => b.high))); add("pwl", Math.min(...pw.map((b) => b.low))); }
  const y = +todayEt.slice(0, 4), m = +todayEt.slice(5, 7);
  const pmKey = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const pm = done.filter((b) => MONTH_DAYS(b.date) === pmKey);
  if (pm.length) { add("pmh", Math.max(...pm.map((b) => b.high))); add("pml", Math.min(...pm.map((b) => b.low))); }
  if (done.length >= 20) { const w = done.slice(-20); add("h20", Math.max(...w.map((b) => b.high))); add("l20", Math.min(...w.map((b) => b.low))); }
  return out;
}

/** The pivots, recent highs and lows, and areas a view draws, with why any pivot set is missing. */
export function fractalLevels(view: FractalView, input: { daily: readonly PivotDayBar[]; todayEt: string; areas?: ReadonlyArray<{ low: number; high: number }> }): { levels: FractalLevel[]; notes: string[] } {
  const notes: string[] = [];
  const levels: FractalLevel[] = [];
  const per = VIEW_PIVOT_PERIOD[view];
  const pv = periodPivots(per, input.daily, input.todayEt);
  if (pv.pivots) for (const k of PIVOT_KEYS) levels.push({ kind: `pivot:${per}:${k}`, price: pv.pivots[k], group: "pivot" });
  else notes.push(`No ${per} pivots: ${pv.reason}.`);
  levels.push(...recentLevels(input.daily, input.todayEt, VIEW_RECENT[view]));
  (input.areas ?? []).forEach((a, i) => {
    if (Number.isFinite(a.low) && Number.isFinite(a.high) && a.high >= a.low) levels.push({ kind: `area:${i}`, price: (a.low + a.high) / 2, group: "area", band: { low: a.low, high: a.high } });
  });
  return { levels, notes };
}
