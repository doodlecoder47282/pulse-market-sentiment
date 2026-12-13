// shared/dowTiming.ts
//
// The day-of-week timing test (owner, Sunday, December 13, 2026, of his friend's "low most likely Monday": "test it
// first. Show it only if it beats chance, with n"). Which weekday held each week's high and each week's low, from
// Schwab's daily $SPX bars, overall and in a small set of named groups (shared/gamePlanRules.ts TIMING_GROUPS),
// against two kinds of chance:
//   - uniform: each of that week's trading days equally likely (a holiday week has fewer days, so more chance each);
//   - shuffled order: the same week's days (each day's gap from the prior close and its high, low and close from its
//     own open) put in every possible order (at most 120); the share of orders that put the extreme on each day. A random walk
//     puts its high and low at the ends of a stretch more often than in the middle, so Monday and Friday beat uniform
//     chance with no timing effect at all; the shuffled-order chance keeps that and takes out the order.
// The test is the exact upper tail of the number of weeks on the top day, each week with its own chance (a binomial
// with a chance per week). Pre-registered (TIMING): the top day is picked on the first two thirds of the weeks and
// must beat both kinds of chance there and again on the last third. Pure and exact: the same bars always give the
// same answer.

import { TIMING, TIMING_GROUPS, type TimingGroupId } from "./gamePlanRules";
import { fullDate } from "./fullDate";
import { isTradingDay, sessionCloseMs } from "./exchangeCalendar";

export interface DayBar { date: string; open: number; high: number; low: number; close: number }
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
export const DAY_SHORT = ["", "Mon", "Tue", "Wed", "Thu", "Fri"];

/** Weekday 1 (Monday) to 5 (Friday) of a New York date; 0 or 6 for a weekend date. */
export function weekdayOf(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (iso: string) => addDays(iso, -((weekdayOf(iso) + 6) % 7));

/** The third Friday of the month that holds `iso`. */
export function thirdFriday(iso: string): string {
  const first = `${iso.slice(0, 7)}-01`;
  const dow = weekdayOf(first);
  return addDays(first, ((5 - dow + 7) % 7) + 14);
}

export interface TimingWeek {
  monday: string;
  /** Weekday of each session, in order (1..5). */
  days: number[];
  highDay: number;
  lowDay: number;
  /** Per weekday 1..5: the chance under each null (0 when that day had no session). */
  uniform: number[];
  shuffledHigh: number[];
  shuffledLow: number[];
  vixPrior: number | null;
  priorUp: boolean | null;
  opex: boolean;
}

/** A small seeded generator (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Index of the first maximum (or minimum). */
const argBest = (xs: readonly number[], better: (a: number, b: number) => boolean) => xs.reduce((bi, x, i) => (better(x, xs[bi]) ? i : bi), 0);

/** Every order of 0..n-1 (n is at most 5 sessions, so at most 120 orders). */
export function allOrders(n: number): number[][] {
  if (n <= 1) return [Array.from({ length: n }, (_, i) => i)];
  const out: number[][] = [];
  for (const rest of allOrders(n - 1)) for (let at = 0; at <= rest.length; at++) out.push([...rest.slice(0, at), n - 1, ...rest.slice(at)]);
  return out;
}

/**
 * The share of all orders of the week's days that put the week's high (and low) on each position, from each day's gap
 * and its high, low and close measured from its own open. Every order is counted (at most 120), so it is exact and
 * needs no random numbers.
 */
export function shuffledShares(prevClose: number, bars: readonly DayBar[]): { high: number[]; low: number[] } {
  const n = bars.length;
  const blocks = bars.map((b, i) => ({ gap: b.open - (i === 0 ? prevClose : bars[i - 1].close), h: b.high - b.open, l: b.low - b.open, c: b.close - b.open }));
  const high = new Array(n).fill(0), low = new Array(n).fill(0);
  const orders = allOrders(n);
  for (const order of orders) {
    let prev = prevClose;
    const hs: number[] = [], ls: number[] = [];
    for (const k of order) { const b = blocks[k]; const open = prev + b.gap; hs.push(open + b.h); ls.push(open + b.l); prev = open + b.c; }
    high[argBest(hs, (a, b) => a > b)]++;
    low[argBest(ls, (a, b) => a < b)]++;
  }
  return { high: high.map((x) => x / orders.length), low: low.map((x) => x / orders.length) };
}

/** The weeks from daily bars (sorted or not), with each week's chances and named conditions. */
export function timingWeeks(barsIn: readonly DayBar[], vixByDate: ReadonlyMap<string, number> | null, opts: { minDays?: number } = {}): TimingWeek[] {
  const minDays = opts.minDays ?? TIMING.minDays;
  const bars = barsIn.filter((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.date) && [b.open, b.high, b.low, b.close].every(fin) && b.high >= b.low && b.open > 0)
    .slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const byWeek = new Map<string, DayBar[]>();
  for (const b of bars) {
    const wd = weekdayOf(b.date);
    if (wd < 1 || wd > 5) continue;
    const k = mondayOf(b.date);
    const g = byWeek.get(k) ?? [];
    if (!g.some((x) => x.date === b.date)) g.push(b);
    byWeek.set(k, g);
  }
  const keys = [...byWeek.keys()].sort();
  const out: TimingWeek[] = [];
  for (let i = 1; i < keys.length; i++) {
    const wk = byWeek.get(keys[i])!;
    const prev = byWeek.get(keys[i - 1])!;
    if (wk.length < minDays) continue;
    // The prior week must be the calendar week just before (no gap in the bars).
    if (addDays(keys[i - 1], 7) !== keys[i]) continue;
    const prevClose = prev[prev.length - 1].close;
    const days = wk.map((b) => weekdayOf(b.date));
    const hi = argBest(wk.map((b) => b.high), (a, b) => a > b), lo = argBest(wk.map((b) => b.low), (a, b) => a < b);
    const sh = shuffledShares(prevClose, wk);
    const per = (xs: number[]) => { const r = [0, 0, 0, 0, 0, 0]; days.forEach((d, j) => { r[d] += xs[j]; }); return r; };
    const uni = [0, 0, 0, 0, 0, 0]; days.forEach((d) => { uni[d] = 1 / days.length; });
    const before = i >= 2 && addDays(keys[i - 2], 7) === keys[i - 1] ? byWeek.get(keys[i - 2])! : null;
    const vix = vixByDate?.get(prev[prev.length - 1].date);
    const tf = thirdFriday(keys[i]);
    out.push({
      monday: keys[i], days, highDay: days[hi], lowDay: days[lo], uniform: uni, shuffledHigh: per(sh.high), shuffledLow: per(sh.low),
      vixPrior: fin(vix) ? vix : null,
      priorUp: before ? prevClose > before[before.length - 1].close : null,
      opex: tf >= keys[i] && tf <= addDays(keys[i], 4),
    });
  }
  return out;
}

/**
 * P(K >= k) where K is the number of successes in independent trials with chances `ps` (exact: a binomial with a
 * chance per trial). Upper tail, for "this day held the extreme more often than chance".
 */
export function upperTail(ps: readonly number[], k: number): number {
  if (k <= 0) return 1;
  let dist = new Float64Array(ps.length + 2);
  dist[0] = 1;
  let n = 0;
  for (const p0 of ps) {
    const p = Math.max(0, Math.min(1, p0));
    const next = new Float64Array(ps.length + 2);
    for (let j = 0; j <= n; j++) { next[j] += dist[j] * (1 - p); next[j + 1] += dist[j] * p; }
    dist = next; n++;
  }
  let s = 0;
  for (let j = k; j <= n; j++) s += dist[j];
  return Math.max(0, Math.min(1, s));
}

export interface TimingCell {
  group: TimingGroupId;
  groupName: string;
  extreme: "high" | "low";
  day: number | null;
  nFit: number; nCheck: number;
  fitCount: number; fitShare: number | null; fitUniform: number | null; fitShuffled: number | null; fitPU: number | null; fitPS: number | null;
  checkCount: number; checkShare: number | null; checkUniform: number | null; checkShuffled: number | null; checkPU: number | null; checkPS: number | null;
  pass: boolean;
  why: string;
}
export interface TimingResult {
  state: "ok" | "not_read";
  reason: string | null;
  version: string;
  weeks: number;
  firstWeek: string | null;
  lastWeek: string | null;
  fitWeeks: number;
  checkWeeks: number;
  vixMedian: number | null;
  vixRead: boolean;
  cells: TimingCell[];
  /** The cells that passed, best (smallest check p) first. */
  passing: TimingCell[];
}

const inGroup = (w: TimingWeek, g: TimingGroupId, vixMed: number | null): boolean => {
  switch (g) {
    case "all": return true;
    case "vix_high": return vixMed != null && w.vixPrior != null && w.vixPrior > vixMed;
    case "vix_low": return vixMed != null && w.vixPrior != null && w.vixPrior <= vixMed;
    case "prior_up": return w.priorUp === true;
    case "prior_down": return w.priorUp === false;
    case "opex": return w.opex;
    case "not_opex": return !w.opex;
  }
};

export const TIMING_VERSION = "1 (2026-12-13)";

/** Run the pre-registered test. */
export function runTimingTest(weeks: readonly TimingWeek[]): TimingResult {
  const ws = weeks.slice().sort((a, b) => (a.monday < b.monday ? -1 : 1));
  const nFit = Math.floor(ws.length * TIMING.fitShare);
  const fit = ws.slice(0, nFit), check = ws.slice(nFit);
  const vixFit = fit.map((w) => w.vixPrior).filter(fin).sort((a, b) => a - b);
  const vixMed = vixFit.length ? (vixFit.length % 2 ? vixFit[(vixFit.length - 1) / 2] : (vixFit[vixFit.length / 2 - 1] + vixFit[vixFit.length / 2]) / 2) : null;
  const tests = TIMING_GROUPS.length * 2;
  const checkMax = TIMING.checkPMax / tests;
  const cells: TimingCell[] = [];
  for (const grp of TIMING_GROUPS) for (const extreme of ["high", "low"] as const) {
    const F = fit.filter((w) => inGroup(w, grp.id, vixMed)), C = check.filter((w) => inGroup(w, grp.id, vixMed));
    const on = (w: TimingWeek) => (extreme === "high" ? w.highDay : w.lowDay);
    const sh = (w: TimingWeek) => (extreme === "high" ? w.shuffledHigh : w.shuffledLow);
    const base: TimingCell = { group: grp.id, groupName: grp.name, extreme, day: null, nFit: F.length, nCheck: C.length, fitCount: 0, fitShare: null, fitUniform: null, fitShuffled: null, fitPU: null, fitPS: null, checkCount: 0, checkShare: null, checkUniform: null, checkShuffled: null, checkPU: null, checkPS: null, pass: false, why: "" };
    if (!F.length) { cells.push({ ...base, why: grp.id.startsWith("vix") && vixMed == null ? "the VIX history was not read" : "no weeks in this group" }); continue; }
    // The top day on the fit weeks: the most weeks over what the shuffled order gives.
    let day = 1, best = -Infinity;
    for (let d = 1; d <= 5; d++) {
      const obs = F.filter((w) => on(w) === d).length, exp = F.reduce((s, w) => s + sh(w)[d], 0);
      if (obs - exp > best) { best = obs - exp; day = d; }
    }
    const stats = (W: TimingWeek[]) => {
      const k = W.filter((w) => on(w) === day).length;
      return {
        count: k, share: W.length ? k / W.length : null,
        uniform: W.length ? W.reduce((s, w) => s + w.uniform[day], 0) / W.length : null,
        shuffled: W.length ? W.reduce((s, w) => s + sh(w)[day], 0) / W.length : null,
        pU: W.length ? upperTail(W.map((w) => w.uniform[day]), k) : null,
        pS: W.length ? upperTail(W.map((w) => sh(w)[day]), k) : null,
      };
    };
    const f = stats(F), c = stats(C);
    const fitOk = F.length >= TIMING.fitNMin && (f.pU ?? 1) < TIMING.fitPMax && (f.pS ?? 1) < TIMING.fitPMax;
    const checkOk = C.length >= TIMING.checkNMin && (c.pU ?? 1) < checkMax && (c.pS ?? 1) < checkMax;
    const why = F.length < TIMING.fitNMin ? `too few weeks to pick a day (${F.length}, at least ${TIMING.fitNMin})`
      : !fitOk ? "the top day did not beat both kinds of chance on the first two thirds"
      : C.length < TIMING.checkNMin ? `too few weeks to check (${C.length}, at least ${TIMING.checkNMin})`
      : !checkOk ? "it did not hold up on the last third" : "beat both kinds of chance on both parts";
    cells.push({
      ...base, day, fitCount: f.count, fitShare: f.share, fitUniform: f.uniform, fitShuffled: f.shuffled, fitPU: f.pU, fitPS: f.pS,
      checkCount: c.count, checkShare: c.share, checkUniform: c.uniform, checkShuffled: c.shuffled, checkPU: c.pU, checkPS: c.pS, pass: fitOk && checkOk, why,
    });
  }
  const passing = cells.filter((x) => x.pass).sort((a, b) => Math.max(a.checkPU ?? 1, a.checkPS ?? 1) - Math.max(b.checkPU ?? 1, b.checkPS ?? 1));
  return {
    state: ws.length ? "ok" : "not_read", reason: ws.length ? null : "no complete weeks in the bars", version: TIMING_VERSION,
    weeks: ws.length, firstWeek: ws[0]?.monday ?? null, lastWeek: ws[ws.length - 1]?.monday ?? null, fitWeeks: fit.length, checkWeeks: check.length,
    vixMedian: vixMed, vixRead: vixFit.length > 0, cells, passing,
  };
}

const pc = (x: number | null) => (x == null ? "n/a" : `${Math.round(x * 100)}%`);
export const pWords = (p: number | null) => (p == null ? "n/a" : p < 0.001 ? "p<0.001" : `p=${p.toFixed(3)}`);

/** The Week plan's line: shown only when a group passed; otherwise "no edge found" with n, for the Details only. */
export function timingLine(r: TimingResult | null, why: string | null = null): { show: boolean; face: string | null; detail: string } {
  if (!r || r.state !== "ok") return { show: false, face: null, detail: `Day-of-week timing: not read (${r?.reason ?? why ?? "the history was not read"}).` };
  const all = r.cells.filter((c) => c.group === "all");
  const ref = all.map((c) => `${c.extreme} on ${c.day ? DAY[c.day] : "n/a"} ${pc(c.fitShare)} of ${c.nFit} weeks vs ${pc(c.fitUniform)} uniform and ${pc(c.fitShuffled)} shuffled (${pWords(c.fitPU)} and ${pWords(c.fitPS)})`).join("; ");
  const span = `weeks of ${r.firstWeek ? fullDate(r.firstWeek) : "n/a"} to ${r.lastWeek ? fullDate(r.lastWeek) : "n/a"}, Schwab daily $SPX bars; top day picked on the first ${r.fitWeeks}, checked on the last ${r.checkWeeks}`;
  if (!r.passing.length) {
    return { show: false, face: null, detail: `Day-of-week timing: no edge found (n=${r.weeks} weeks: ${span}). Every week: ${ref}. No group's top day beat both kinds of chance on both parts${r.vixRead ? "" : "; the VIX groups were not read"}.` };
  }
  const c = r.passing[0];
  const face = `Weekly ${c.extreme} most often ${DAY_SHORT[c.day ?? 0]}: ${pc(c.checkShare)} vs ${pc(c.checkShuffled)} chance (n=${c.nCheck}, ${pWords(Math.max(c.checkPU ?? 1, c.checkPS ?? 1))})`;
  return { show: true, face, detail: `Day-of-week timing (n=${r.weeks} weeks: ${span}): in ${c.groupName}, the week's ${c.extreme} fell on ${DAY[c.day ?? 0]} in ${pc(c.checkShare)} of the last ${c.nCheck} weeks against ${pc(c.checkUniform)} uniform and ${pc(c.checkShuffled)} shuffled-order chance (${pWords(c.checkPU)} and ${pWords(c.checkPS)}); first two thirds ${pc(c.fitShare)} of ${c.nFit}. A count of what happened, not a forecast. Every week: ${ref}.` };
}

// ── The plain count by weekday (the Models week board, shared/weekBoard.ts) ───────────────────

/**
 * How many of the weeks put the week's high, and its low, on each weekday, with the shuffled-order chance beside each
 * share. A count of what happened over the same weeks the test above reads; it adds no test of its own and is never a
 * forecast. Index 1 (Monday) to 5 (Friday); index 0 is unused.
 */
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** The close of the week's last session (4:00 PM ET, 1:00 PM on a half day), from the exchange calendar. */
function weekEndMs(monday: string): number {
  let last: string | null = null;
  for (let d = 4; d >= 0 && !last; d--) { const iso = addDays(monday, d); if (isTradingDay(iso)) last = iso; }
  return last ? sessionCloseMs(last) ?? Number.POSITIVE_INFINITY : Date.parse(`${addDays(monday, 4)}T21:00:00Z`);
}

export interface DayTable {
  weeks: number;
  firstWeek: string | null;
  lastWeek: string | null;
  highCount: number[]; lowCount: number[];
  highShare: number[]; lowShare: number[];
  /** The mean share of all orders of each week's days that put the extreme on that weekday. */
  highChance: number[]; lowChance: number[];
}

export function dayTable(weeks: readonly TimingWeek[], nowMs: number | null = null): DayTable {
  // Complete weeks only: a week whose last session has not closed at `nowMs` is left out (its high and low can still
  // move, and "n weeks" has to be true). `lastClosedMs` is asked only for the weeks that could still be open.
  const open = (w: TimingWeek) => nowMs != null && addDays(w.monday, 7) > isoOf(nowMs - 8 * 86_400_000) && weekEndMs(w.monday) > nowMs;
  const ws = weeks.filter((w) => !open(w)).sort((a, b) => (a.monday < b.monday ? -1 : 1));
  const zero = () => [0, 0, 0, 0, 0, 0];
  const highCount = zero(), lowCount = zero(), hc = zero(), lc = zero();
  for (const w of ws) {
    if (w.highDay >= 1 && w.highDay <= 5) highCount[w.highDay]++;
    if (w.lowDay >= 1 && w.lowDay <= 5) lowCount[w.lowDay]++;
    for (let d = 1; d <= 5; d++) { hc[d] += w.shuffledHigh[d] ?? 0; lc[d] += w.shuffledLow[d] ?? 0; }
  }
  const n = ws.length;
  const share = (xs: number[]) => xs.map((x) => (n ? x / n : 0));
  return {
    weeks: n, firstWeek: ws[0]?.monday ?? null, lastWeek: ws[n - 1]?.monday ?? null,
    highCount, lowCount, highShare: share(highCount), lowShare: share(lowCount), highChance: share(hc), lowChance: share(lc),
  };
}
