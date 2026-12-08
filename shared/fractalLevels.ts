// shared/fractalLevels.ts
//
// The levels the nested-horizon Models chart adds to the option levels (owner, 2026-12-07: "pivots to
// calculate a more precise visual for our path"): classic floor pivots of the prior day, week or month,
// recent highs and lows, and unusual-volume areas. Each is a price the route may turn at; none is a forecast.
// Pure: the bars and areas come in from server/modelFractal.ts.

import { periodPivots, pivotDateWords, priorPeriodRange, type PivotDayBar, type PivotPeriod } from "./floorPivots";
import { daySession, etClockLabel, sessionEndMs, type FractalView } from "./modelFractal";
import { etClock, etDate, etWallToEpochMs, prevTradingDay, REGULAR_OPEN_MIN, sessionCloseMinutes } from "./exchangeCalendar";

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

/** The session the chart projects at an instant: today's while it is open or yet to open, else the next one. */
export function projectedSession(nowMs: number): string {
  return daySession(etDate(nowMs), nowMs);
}

/**
 * Schwab's daily bars can lack the session that closed this evening. When the 5-minute bars hold that whole
 * session (from the open to the last five minutes), its high, low and close are built from them and the note says
 * so; a partial session is not built (its high or low could be short), and the prior-day levels then say why.
 */
export function withLatestSession(daily: readonly PivotDayBar[], intra: ReadonlyArray<{ t: number; o: number; h: number; l: number; c: number }>, nowMs: number): { bars: PivotDayBar[]; note: string | null } {
  const bars = daily.slice();
  const prior = prevTradingDay(projectedSession(nowMs));
  if (bars.some((b) => b.date === prior)) return { bars, note: null };
  const closeMin = sessionCloseMinutes(prior);
  if (closeMin == null || nowMs < sessionEndMs(prior)) return { bars, note: null };
  const inSession = intra.filter((b) => [b.o, b.h, b.l, b.c].every((x) => Number.isFinite(x) && x > 0) && b.h >= b.l)
    .filter((b) => { const c = etClock(b.t); return c.date === prior && c.minutes >= REGULAR_OPEN_MIN && c.minutes < closeMin; })
    .sort((a, b) => a.t - b.t);
  if (!inSession.length) return { bars, note: null };
  // One bar per 5-minute slot (review of PR #344: a duplicate bar with a high of 9999 became the session's high).
  // Two bars in one slot that agree are one bar; two that disagree leave that slot unknown, so the session is
  // counted as gapped and is not built.
  const bySlot = new Map<number, { t: number; o: number; h: number; l: number; c: number }>();
  const clash = new Set<number>();
  for (const b of inSession) {
    const m = etClock(b.t).minutes - ((etClock(b.t).minutes - REGULAR_OPEN_MIN) % 5);
    const had = bySlot.get(m);
    if (!had) bySlot.set(m, b);
    else if (had.o !== b.o || had.h !== b.h || had.l !== b.l || had.c !== b.c) clash.add(m);
  }
  const day = [...bySlot.entries()].filter(([m]) => !clash.has(m)).map(([, b]) => b).sort((a, b) => a.t - b.t);
  // Every 5-minute bar of the session, from the one starting 9:30 AM to the one ending at the close (1:00 PM on a
  // half day): a missing bar could hold the high, the low or the close, so the session is then not built.
  const have = new Set(day.map((b) => etClock(b.t).minutes));
  const missing: number[] = [];
  for (let m = REGULAR_OPEN_MIN; m < closeMin; m += 5) if (!have.has(m) && !clash.has(m)) missing.push(m);
  if (missing.length || clash.size) {
    const at = (m: number) => etClockLabel(etWallToEpochMs(prior, m));
    const runsOf = (list: number[]) => {
      const runs: string[] = [];
      for (let i = 0; i < list.length; i++) {
        let j = i;
        while (j + 1 < list.length && list[j + 1] === list[j] + 5) j++;
        runs.push(`${at(list[i])} to ${at(list[j] + 5)}`);
        i = j;
      }
      return `${runs.slice(0, 3).join("; ")}${runs.length > 3 ? "; ..." : ""} ET`;
    };
    const of = (closeMin - REGULAR_OPEN_MIN) / 5;
    const clashList = [...clash].sort((a, b) => a - b);
    const parts = [
      ...(missing.length ? [`are missing ${missing.length} of ${of} (${runsOf(missing)})`] : []),
      ...(clashList.length ? [`hold two different bars for ${clashList.length} of ${of} (${runsOf(clashList)})`] : []),
    ];
    return { bars, note: `Schwab's daily bars hold no bar yet for ${pivotDateWords(prior)}, and its 5-minute bars ${parts.join(" and ")}, so that session is missing: it is not built from them.` };
  }
  bars.push({ date: prior, open: day[0].o, high: Math.max(...day.map((b) => b.h)), low: Math.min(...day.map((b) => b.l)), close: day[day.length - 1].c });
  return { bars, note: `Schwab's daily bars hold no bar yet for ${pivotDateWords(prior)}; its high, low and close are built from its 5-minute bars, every one from 9:30 AM to the ${etClockLabel(etWallToEpochMs(prior, closeMin))} close.` };
}

/** Recent highs and lows from complete prior periods before the session being projected (`sessionIso`). */
export function recentLevels(bars: readonly PivotDayBar[], sessionIso: string, keys: readonly string[]): FractalLevel[] {
  const out: FractalLevel[] = [];
  const add = (k: string, price: number | null | undefined) => { if (keys.includes(k) && price != null && Number.isFinite(price)) out.push({ kind: `recent:${k}`, price, group: "recent" }); };
  const per: Array<[PivotPeriod, string, string]> = [["day", "pdh", "pdl"], ["week", "pwh", "pwl"], ["month", "pmh", "pml"]];
  for (const [p, hk, lk] of per) {
    if (!keys.includes(hk) && !keys.includes(lk)) continue;
    const { range } = priorPeriodRange(p, bars, sessionIso);
    if (range) { add(hk, range.high); add(lk, range.low); }
  }
  // The last 20 sessions only when they run up to the prior session (never a window that stops earlier).
  const done = bars.filter((b) => b.date < sessionIso && b.high > 0 && b.low > 0).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  if (done.length >= 20 && done[done.length - 1].date === prevTradingDay(sessionIso)) {
    const w = done.slice(-20); add("h20", Math.max(...w.map((b) => b.high))); add("l20", Math.min(...w.map((b) => b.low)));
  }
  return out;
}

/**
 * The pivots, recent highs and lows, and areas a view draws, with why any are missing. "Prior" is relative to
 * the session the chart projects (projectedSession), so after the close and at weekends the pivots belong to the
 * period that has just ended.
 */
export function fractalLevels(view: FractalView, input: { daily: readonly PivotDayBar[]; nowMs: number; intraday?: ReadonlyArray<{ t: number; o: number; h: number; l: number; c: number }>; areas?: ReadonlyArray<{ low: number; high: number }> }): { levels: FractalLevel[]; notes: string[]; sessionIso: string } {
  const notes: string[] = [];
  const levels: FractalLevel[] = [];
  const sessionIso = projectedSession(input.nowMs);
  const { bars, note } = withLatestSession(input.daily, input.intraday ?? [], input.nowMs);
  if (note) notes.push(note);
  const per = VIEW_PIVOT_PERIOD[view];
  const pv = periodPivots(per, bars, sessionIso);
  if (pv.pivots) for (const k of PIVOT_KEYS) levels.push({ kind: `pivot:${per}:${k}`, price: pv.pivots[k], group: "pivot" });
  else notes.push(`No ${per} pivots for the session of ${pivotDateWords(sessionIso)}: ${pv.reason}.`);
  levels.push(...recentLevels(bars, sessionIso, VIEW_RECENT[view]));
  (input.areas ?? []).forEach((a, i) => {
    if (Number.isFinite(a.low) && Number.isFinite(a.high) && a.high >= a.low) levels.push({ kind: `area:${i}`, price: (a.low + a.high) / 2, group: "area", band: { low: a.low, high: a.high } });
  });
  return { levels, notes, sessionIso };
}

// ── SPY's unusual-volume areas in SPX points ────────────────────────────────

export interface CloseBar { date: string; close: number }
export interface AreaDayRatio { date: string; ratio: number; from: "close" | "5-minute bar"; atMs: number | null }
/**
 * SPY's areas converted to SPX points day by day (review of PR #344: a live ratio mixed SPY's after-hours trades
 * with the index's 4 PM value). Each day an area was built on has its own ratio: the two regular-session closes
 * from the daily bars; for a session the daily bars do not hold yet, the two 5-minute bars that end at the same
 * time in the regular session (that time is printed). An area built on days whose ratios differ (an ex-dividend
 * day between them) covers each day's conversion: its low at the smallest ratio, its high at the largest. An area
 * with a day that has no ratio is left out and counted.
 */
export function convertAreasByDay<A extends { low: number; high: number; dayList: string[] }>(
  areas: readonly A[], spx: readonly CloseBar[], spy: readonly CloseBar[],
  intra?: { spx: ReadonlyArray<{ t: number; c: number }>; spy: ReadonlyArray<{ t: number; c: number }> },
): { areas: Array<A & { ratioLow: number; ratioHigh: number }>; ratios: AreaDayRatio[]; dropped: number; line: string } {
  const spyBy = new Map(spy.filter((b) => b.close > 0).map((b) => [b.date, b.close]));
  const ratios = new Map<string, AreaDayRatio>();
  for (const b of spx) { const y = spyBy.get(b.date); if (b.close > 0 && y) ratios.set(b.date, { date: b.date, ratio: b.close / y, from: "close", atMs: null }); }
  if (intra) {
    const spyAt = new Map(intra.spy.filter((b) => b.c > 0).map((b) => [b.t, b.c]));
    const regular = (t: number) => { const c = etClock(t); const close = sessionCloseMinutes(c.date); return close != null && c.minutes >= REGULAR_OPEN_MIN && c.minutes < close; };
    const common = intra.spx.filter((b) => b.c > 0 && spyAt.has(b.t) && regular(b.t)).sort((a, b) => a.t - b.t);
    const byDay = new Map<string, { t: number; c: number }>();
    for (const b of common) byDay.set(etClock(b.t).date, b);
    for (const [date, b] of byDay) if (!ratios.has(date)) ratios.set(date, { date, ratio: b.c / spyAt.get(b.t)!, from: "5-minute bar", atMs: b.t + 5 * 60_000 });
  }
  const out: Array<A & { ratioLow: number; ratioHigh: number }> = [];
  let dropped = 0;
  const used = new Map<string, AreaDayRatio>();
  for (const a of areas) {
    const rs = (a.dayList ?? []).map((d) => ratios.get(d));
    if (!rs.length || rs.some((r) => !r)) { dropped++; continue; }
    for (const r of rs) used.set(r!.date, r!);
    const lo = Math.min(...rs.map((r) => r!.ratio)), hi = Math.max(...rs.map((r) => r!.ratio));
    out.push({ ...a, low: +(a.low * lo).toFixed(2), high: +(a.high * hi).toFixed(2), ratioLow: +lo.toFixed(4), ratioHigh: +hi.toFixed(4) });
  }
  const list = [...used.values()].sort((x, y) => (x.date < y.date ? -1 : 1));
  const live = list.filter((r) => r.from === "5-minute bar");
  const span = list.length ? `${Math.min(...list.map((r) => r.ratio)).toFixed(4)} to ${Math.max(...list.map((r) => r.ratio)).toFixed(4)} over ${list.length} session${list.length === 1 ? "" : "s"}` : "no session";
  const line = `Unusual-volume areas are SPY's, converted to SPX points at each day's SPX/SPY close ratio (regular-session closes from Schwab's daily bars; ratios ${span})`
    + (live.length ? `; ${live.map((r) => `${pivotDateWords(r.date)} has no daily close yet, so its ratio is the two 5-minute bars ending ${etClockLabel(r.atMs!)} ET`).join("; ")}` : "")
    + `. An area built on days with different ratios covers each day's conversion.`
    + (dropped ? ` ${dropped} area${dropped === 1 ? " was" : "s were"} left out: a day ${dropped === 1 ? "it was" : "they were"} built on has no ratio.` : "");
  return { areas: out, ratios: list, dropped, line };
}
