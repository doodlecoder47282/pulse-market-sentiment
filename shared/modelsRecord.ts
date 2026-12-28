// shared/modelsRecord.ts
//
// What the Models tab's own rows of the weekly record are (shared/weeklyRecord.ts): the priced paths and the levels of
// its four views, which no record kept. Rules only, pure; the store is server/modelsRecord.ts.
//
// Saved, only from a read the tab has already made (no read is asked for, no timer):
//   - a symbol's priced paths once a session, at the first current read between 9:35 AM and noon ET: each date's top,
//     middle and bottom line. A read after noon is not saved: a range priced near the close holds it almost by itself.
//   - a view's levels once for each end date (the day, the week's last session, the month's expiry, the quarter's), so a
//     level is not counted again every day it stays on screen.
// Graded, from settled daily bars only (outlookWindowRecord.ts settledBars):
//   - a range on its own date's settled close, edges inside;
//   - a level by Outlook's rule (gradeLevel there) carried to the view's end date, and only once that date has settled.
//     A level reached early is not graded early: the reached ones would otherwise be counted before the others.
//   - a date the bars have passed without holding is "not graded", never a miss.
import { etClock, etDate, isRegularSessionOpen, nextTradingDay } from "./exchangeCalendar";
import { SAVE_FROM_MIN, whyText, type DayBar } from "./outlookWindowRecord";
import type { PathMark, PricedPath } from "./pricedPaths";
import { looksLikeSplit } from "./projectionRecord";

export const SAVE_UNTIL_MIN = 12 * 60;
/** A read older than this is not the one on screen now. */
export const READ_MAX_AGE_MS = 20 * 60_000;
/** The symbols whose paths are saved, with the symbol their daily bars are asked under. VIX is left out (weeklyRecord.ts NOT_RECORDED). */
export const PATH_BARS: Readonly<Record<string, string>> = { SPX: "$SPX", SPY: "SPY", QQQ: "QQQ", IWM: "IWM", NDX: "$NDX" };

export function saveWindowOpen(nowMs: number): boolean {
  const m = etClock(nowMs).minutes;
  return isRegularSessionOpen(nowMs) && m >= SAVE_FROM_MIN && m < SAVE_UNTIL_MIN;
}
const pos = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const fresh = (atMs: unknown, nowMs: number): boolean => pos(atMs) && atMs <= nowMs && nowMs - atMs <= READ_MAX_AGE_MS && etDate(atMs) === etDate(nowMs);

/** The marks to save from one symbol's read, or null when the read is not this morning's own. */
export function pathToSave(p: PricedPath, nowMs: number): { spot: number; marks: PathMark[] } | null {
  if (!saveWindowOpen(nowMs) || !Object.hasOwn(PATH_BARS, p.name)) return null;
  if (p.state !== "ok" || p.stale || p.lastSession || !pos(p.spot) || !fresh(p.priceAsOfMs, nowMs)) return null;
  const today = etDate(nowMs);
  const marks = p.marks.filter((m) => m.date >= today && pos(m.lower) && pos(m.base) && pos(m.upper) && m.lower <= m.base && m.base <= m.upper);
  return marks.length ? { spot: p.spot, marks } : null;
}

export const VIEWS = ["daily", "weekly", "monthly", "quarterly"] as const;
export type ModelsView = (typeof VIEWS)[number];
export const VIEW_SET: Record<ModelsView, string> = { daily: "Today levels", weekly: "Week levels", monthly: "Month levels", quarterly: "3 Months levels" };
/**
 * The record's set for a saved level. Month and 3 Months levels counted on S&P 500 options (from December 28, 2026) are a
 * different measure from the converted SPY strikes saved before, so the two are never added into one count.
 */
export const levelRecordSet = (view: ModelsView, chain: string | null | undefined): string => (!readsShared(view) && chain === "$SPX" ? `${VIEW_SET[view]}, S&P 500 options` : VIEW_SET[view]);
export interface LevelToSave { view: ModelsView; endDay: string; kind: string; own: boolean; price: number; side: "above" | "below" | "at"; spot: number; /** The chain the view counted ("$SPX", "SPY"); null when the build did not say. */ chain: string | null }
/** The part of /api/models the save reads. */
export interface ModelsJson {
  session?: string; stale?: boolean;
  horizons?: Partial<Record<ModelsView, { spot?: number; targetIso?: string; chainAsOfMs?: number; chainStale?: boolean; chainLastSession?: boolean; chainSymbol?: string; levelSource?: { own: readonly string[]; shared?: readonly string[] } | null; levels?: Array<{ kind: string; price: number }> } | null>>;
}
const OWN: Record<string, string> = { callWall: "ceiling", putWall: "floor" };
/** The views that read their ceiling and floor from the Signals map (shared/modelLevelWords.ts). Month and 3 Months never do. */
export const readsShared = (view: ModelsView): boolean => view === "daily" || view === "weekly";
/** Whether a view's level above or below is the model's own count. A Today or Week view that names no source is its own: nothing says it was read from the map. */
const isOwn = (view: ModelsView, kind: string, src: { own: readonly string[] } | null | undefined): boolean => !!OWN[kind] && (src ? src.own.includes(OWN[kind]) : readsShared(view));
/** Within this share of the price a level has no side (server/models.ts ModelLevel.side). */
export const AT_SHARE = 0.0005;
export function levelsToSave(m: ModelsJson | null | undefined, nowMs: number): LevelToSave[] {
  if (!m || m.stale || m.session !== "live" || !saveWindowOpen(nowMs)) return [];
  const today = etDate(nowMs), out: LevelToSave[] = [];
  for (const view of VIEWS) {
    const h = m.horizons?.[view];
    if (!h || h.chainStale || h.chainLastSession || !pos(h.spot) || !h.targetIso || h.targetIso < today || !fresh(h.chainAsOfMs, nowMs)) continue;
    for (const l of h.levels ?? []) {
      if (l.kind === "spot" || !pos(l.price)) continue;
      const side = Math.abs(l.price / h.spot - 1) <= AT_SHARE ? "at" : l.price > h.spot ? "above" : "below";
      out.push({ view, endDay: h.targetIso, kind: l.kind, own: isOwn(view, l.kind, h.levelSource), price: l.price, side, spot: h.spot, chain: h.chainSymbol ?? null });
    }
  }
  return out;
}

const NO_BAR = "the daily bars hold no price for a session it needs";
export type RangeGrade = { outcome: "inside" | "outside"; close: number; why: null } | { outcome: "not graded"; close: number | null; why: string };
/** A path's grade on its date; null until that date's close has settled. */
export function gradePath(m: { date: string; spot: number; lower: number; upper: number }, settled: readonly DayBar[]): RangeGrade | null {
  const b = settled.find((x) => x.date === m.date);
  if (!b) return settled.some((x) => x.date > m.date) ? { outcome: "not graded", close: null, why: NO_BAR } : null;
  if (looksLikeSplit(m.spot, b.close)) return { outcome: "not graded", close: b.close, why: "the close is so far from the saved price that it is a split or a bad bar" };
  return { outcome: b.close >= m.lower && b.close <= m.upper ? "inside" : "outside", close: b.close, why: null };
}

export interface LevelGradeTo { outcome: "reached" | "not reached" | "not graded"; reachedDay: string | null; maybe: boolean; why: string | null }
/** Outlook's level rule to any end date; null until that date has settled. */
export function gradeLevelTo(l: { price: number; side: "above" | "below" | "at" }, saveDay: string, endDay: string, settled: readonly DayBar[]): LevelGradeTo | null {
  const none = (why: string, maybe = false): LevelGradeTo => ({ outcome: "not graded", reachedDay: null, maybe, why });
  const last = settled[settled.length - 1]?.date;
  // The end date itself, or (when the exchange was shut that day) a session after it.
  if (!last || last < endDay) return null;
  if (l.side === "at") return none(whyText("at-price", "at"));
  const by = new Map(settled.map((b) => [b.date, b]));
  const save = by.get(saveDay);
  const days: Array<DayBar | undefined> = [];
  for (let d = nextTradingDay(saveDay); d <= endDay; d = nextTradingDay(d)) days.push(by.get(d));
  if (!save || days.some((b) => !b)) return none(NO_BAR);
  const at = l.price, up = l.side === "above";
  if (up ? save.close >= at : save.close <= at) return { outcome: "reached", reachedDay: saveDay, maybe: false, why: null };
  let prev = save.close;
  for (const b of days as DayBar[]) {
    if (Math.min(b.low, prev) <= at && at <= Math.max(b.high, prev)) return { outcome: "reached", reachedDay: b.date, maybe: false, why: null };
    prev = b.close;
  }
  if (up ? save.high >= at : save.low <= at) return none(whyText("save-day-touch", l.side), true);
  return { outcome: "not reached", reachedDay: null, maybe: false, why: null };
}
