// shared/weekBoard.ts
//
// The Models tab's week board (owner, Sunday, December 13, 2026: "models to be a bit more updated with something like
// this around the sides of the model and a thing where we can copy image to paste into other chats"): the cards beside
// and under the model on the Week view, and the one share image made from them. Pure: the server gathers the inputs
// (server/weekBoard.ts) from what the desk already computes and this lays them out. It invents no number:
//   - week levels: the Game plan's ceiling, hold line, floor and nearest ladder levels (shared/gamePlan.ts), each with
//     the option-priced chance of the week's close beyond it, read off the one CDF grid /api/models publishes for the
//     Week view (the same grid the plan's bands come from); no grid, no odds
//   - week range: the central 50%, 75% and 90% of that same grid (shared/gamePlan.ts centralBand)
//   - this week's expiries: Heatseeker's call wall, put wall and net dealer gamma sign for each remaining expiry of the
//     week, and Outlook's max pain for it (two tools, labelled, never forced to agree)
//   - day by day: each expiry's priced move (one standard deviation of that day's close from its at-the-money straddle,
//     server/modelFractal.ts terms) around the price now, its middle half (0.6745 of it), the day's scheduled events
//     (server/econWeek.ts) and, for a finished session, its real bar
//   - week low and high day odds: a count of which weekday held each past week's high and low over Schwab's daily $SPX
//     bars (shared/dowTiming.ts dayTable), always with n and the weeks covered; a count, not a forecast
//   - trend by timeframe: the price against the week's and the day's floor pivot (shared/floorPivots.ts), and the
//     60-minute and 15-minute moving-average stacks (server/mtfStack.ts); two measures, each named on its row
//   - VIX: Schwab's daily $VIX closes
// What the reference sheet shows that the desk does not compute is left out and listed in WEEK_BOARD_GAPS (the Details
// say so): a path close or median per day, hold and fail levels per day, a forward VIX band, odds for a day's own high
// or low. Every word on a card face, in Details, in Copy for AI and on the image comes from here, so one test reads them
// all (tests/quant/week-board.test.ts): at most 40 words a face, no banned word, every counted rate with its n.

import { GRID_NARROW_WHY, gridHoldsMiddle } from "./viewOdds";
import { FED_TENTATIVE } from "./releaseDates";
import { BANNED_WORDS_RE, TOUCH_AWAY_PTS } from "./gamePlanRules";
import { centralBand, dealerFace, rowSide, EXPIRY_NAMES, EXPIRY_WORDS, planSetGroups, planWallNames, px, staleWeekWhy, type CdfPoint, type GamePlan, type GamePlanState } from "./gamePlan";
import { MIDDLE_HALF_Z } from "./modelFractal";
import { periodPivots, type PivotDayBar } from "./floorPivots";
import { DAY_SHORT, weekdayOf, type DayTable } from "./dowTiming";
import { addDays, etDate, holidayName, isTradingDay, sessionCloseMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { etFullLabel, etTimeLabel } from "./etTime";
import { wordCount } from "./aiContext";
import type { SetRef } from "./levelBook";
import { setGroupsText, type LevelSetGroup } from "./modelLevelWords";
import { levelSetLabel } from "./levelPlainName";
import { pivotRoutes, routeLevels, type Route } from "./modelFractal";
import { eventLine, isPivotName, unifyClusters, latestPivotsNote, periodPivotLevels, periodRead, readChartLevels, readLines, stepLines, type PeriodRead, type ReadLevel } from "./periodRead";
import { SHARE_FORMATS, SHARE_MARK, SHARE_NOTICE, minTextPxOf, buildShareChart, dayChange, earlyCloseTag, ladderLine, shareCardTexts, type RailBlock, type ShareCardSpec, type ShareChart, type ShareFormat, type ShareLevel, type StripCard, type StripLine } from "./shareChart";

export const WEEK_BOARD_VERSION = "1 (2026-12-13)";

/** The week board's registered cards (shared/workspacePanels.ts), in the order the Models tab places them. */
export const WEEK_CARDS = ["models-week-trend", "models-week-levels", "models-week-range", "models-week-expiries", "models-week-dayodds", "models-week-vix", "models-week-days"] as const;
export type WeekCard = (typeof WEEK_CARDS)[number];
/** The cards of the right-hand column beside the model from 1024 px. */
export const WEEK_SIDE_CARDS: readonly WeekCard[] = ["models-week-trend", "models-week-levels", "models-week-range", "models-week-expiries", "models-week-dayodds"];

/** The central shares of the option-implied distribution the Week range card reads. Hand-set. */
export const WEEK_RANGE_COVERAGES = [0.5, 0.75, 0.9] as const;
/** A card face's words with Details closed (shared/aiContext.ts CARD_WORD_BUDGET). */
export const WEEK_FACE_WORDS = 40;
/** Sessions of real candles left of "now" on the share image. */
export const IMAGE_PAST_SESSIONS = 10;
/** VIX closes shown. */
export const VIX_SESSIONS = 30;
/** The share image's formats and its words: shared/shareChart.ts (one layout for every horizon). */
export const IMAGE_MARK = "Batcave";
export const IMAGE_DISCLAIMER = "Not financial advice.";

/** What the reference weekly sheet shows that the desk does not compute. Named, never filled in. */
export const WEEK_BOARD_GAPS: ReadonlyArray<{ part: string; why: string }> = [
  { part: "A path close and a median close for each day", why: "the model's main path has no drift (it stays at the price now) and only the week's expiry has a published distribution, so no day has a path close or a median of its own" },
  { part: "Hold and fail levels for each day", why: "the hold line is graded for the week and for the 0DTE morning map only; no tested rule names one per weekday" },
  { part: "A forward band for the VIX", why: "the desk has no model of where the VIX goes next; only its history is read" },
  { part: "Odds for each day's own high or low", why: "the count is of which weekday held the week's high and low; nothing counts a day's own turn" },
  { part: "Odds that a level is touched during the week", why: "the grid prices the week's close only; a touch needs the path, which is not priced" },
];

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const WD_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dowOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const md = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
const longDay = (iso: string, year: boolean) => `${WD_LONG[dowOf(iso)]}, ${MONTH_LONG[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}${year ? `, ${iso.slice(0, 4)}` : ""}`;
const pc = (x: number) => (x < 0.005 ? "<1%" : x > 0.995 ? ">99%" : `${Math.round(x * 100)}%`);
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const span = (lo: number, hi: number) => `${px(lo)}–${px(hi)}`;

/** The week's last trading day (Thursday on a holiday Friday such as Christmas, Friday, December 25, 2026). */
export function weekLastSession(mondayIso: string): string {
  for (let d = 4; d > 0; d--) { const iso = addDays(mondayIso, d); if (isTradingDay(iso)) return iso; }
  return addDays(mondayIso, 4);
}
/** "Dec 21–24, 2026": the week's span to its last trading day (review of #382: never Christmas Day). */
export function weekSpan(mondayIso: string): string {
  const fri = weekLastSession(mondayIso);
  return mondayIso.slice(0, 7) === fri.slice(0, 7) ? `${md(mondayIso)}–${+fri.slice(8, 10)}, ${fri.slice(0, 4)}`
    : mondayIso.slice(0, 4) === fri.slice(0, 4) ? `${md(mondayIso)}–${md(fri)}, ${fri.slice(0, 4)}` : `${fullDate(mondayIso)}–${fullDate(fri)}`;
}

/** "SPX week of Monday, December 14 to Friday, December 18, 2026" (both years when the week crosses one); to the week's last trading day. */
export function weekTitle(mondayIso: string): string {
  const fri = weekLastSession(mondayIso);
  return `SPX week of ${longDay(mondayIso, mondayIso.slice(0, 4) !== fri.slice(0, 4))} to ${longDay(fri, true)}`;
}

/** The first few words of a reason, for a face line; the Details hold all of it. */
export function shortWhy(w: string | null | undefined, words = 8): string {
  const s = String(w ?? "no reason given").replace(/\s+/g, " ").trim().split(/[.;:(]/)[0].trim();
  return s.split(" ").slice(0, words).join(" ") || "no reason given";
}

/** A string with any word the desk keeps off its screens taken out (a calendar's title, a chart tag). */
export function houseWords(s: string): string {
  return s.split(/\s+/).filter((w) => !BANNED_WORDS_RE.test(w)).join(" ").trim();
}

/** A reason as a card may say it: one line, the house's words only, never empty. */
export function cleanWhy(w: string | null | undefined, fallback = "no reason given"): string {
  return houseWords(String(w ?? "").replace(/\s+/g, " ").trim()).slice(0, 200) || fallback;
}

/** "read 1:29 AM ET" for a read today; "read Dec 11, 2026, 4:00 PM ET" for one from another day (the year always). */
export function readWhenYear(ms: number | null, nowMs: number): string {
  if (ms == null || !fin(ms)) return "read time not stated";
  return etDate(ms) === etDate(nowMs) ? `read ${etTimeLabel(ms)}` : `read ${fullDate(etDate(ms))}, ${etTimeLabel(ms)}`;
}

/** Why the week's levels are not read while the Week view still prices another week (Friday after the close, a holiday Friday): one rule with the Game plan (shared/gamePlan.ts). */
export { staleWeekWhy };

/** A level's name in the house's words: the chart's "Downside target" reads "Downside level". */
export function houseLevelName(s: string): string {
  return houseWords(s.replace(/\btargets?\b/gi, "level")) || "Level";
}

/** A calendar's time the normal way: "8:30am et" reads "8:30 AM ET". Anything else is returned trimmed. */
export function eventTime(s: string | null | undefined): string {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?(?:\s*e[sd]?t)?\s*$/i.exec(String(s ?? ""));
  return m ? `${+m[1]}:${m[2] ?? "00"} ${m[3].toUpperCase()}M ET` : String(s ?? "").trim();
}

/** A calendar chip's name without the time it repeats at its end ("Retail Sales 8:30am" reads "Retail Sales"). */
export function eventName(s: string | null | undefined): string {
  return String(s ?? "").replace(/\s+\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?\s*(?:e[sd]?t)?\s*$/i, "").trim() || String(s ?? "").trim();
}

// ── Inputs ──────────────────────────────────────────────────────────────────

export interface Part<T> { state: "ok" | "not_read"; reason: string | null; asOfMs: number | null; value: T }
export const notRead = <T>(value: T, reason: string): Part<T> => ({ state: "not_read", reason, asOfMs: null, value });

export interface StackIn { alignment: "bull" | "bear" | "mixed" | "insufficient"; line: number | null }
export interface ExpiryIn {
  iso: string;
  heat: { state: "ok" | "not_read"; reason: string | null; callWall: number | null; putWall: number | null; sign: 1 | -1 | null; readAtMs: number | null };
  maxPain: { value: number | null; reason: string | null };
}
export interface EventIn { title: string; time: string; estimated: boolean }

export interface WeekBoardInputs {
  nowMs: number;
  /** The demo edition: every number is from the simulated market. */
  sample: boolean;
  /** The Week view's Game plan (server/gamePlan.ts). */
  plan: GamePlan;
  /**
   * The last date the Week view prices (its targetIso), when that date is outside the titled week: from Friday's close
   * to midnight, and on a holiday Friday, the plan's window is next week while /api/models still prices the week that
   * ended. The plan's levels, ladders, priced move and the odds grid are then another week's and are not shown.
   */
  staleWeek?: string | null;
  /** The Week view's CDF grid, only when its odds are option-priced. */
  cdf: { expiry: string | null; points: CdfPoint[] } | null;
  oddsWhy: string | null;
  /** VIX3M over VIX as /api/models reads it. */
  vixTerm: number | null;
  daily: Part<PivotDayBar[]>;
  /** Each expiry's priced move: one standard deviation of the close on that date (server/modelFractal.ts). */
  terms: Part<Array<{ expiry: string; oneSigma: number }>>;
  vix: Part<Array<{ date: string; close: number }>>;
  stacks: Part<{ h1: StackIn | null; m15: StackIn | null }>;
  expiries: ExpiryIn[];
  maxPainAtMs: number | null;
  timing: { table: DayTable | null; reason: string | null; passFace: string | null; detail: string };
  events: Part<Array<{ iso: string; events: EventIn[] }>>;
}

// ── The board ───────────────────────────────────────────────────────────────

export interface TrendRow { tf: "Week" | "Day" | "60 min" | "15 min"; state: "above" | "below" | "at" | "up" | "down" | "mixed" | "not_read"; line: number | null; lineName: string; why: string | null }
export interface LevelRow { name: string; price: number; kind: "ceiling" | "hold" | "floor" | "ladder"; side: "above" | "below"; odds: number | null }
export interface RangeBand { coverage: number; lo: number; hi: number }
export interface ExpiryRow { iso: string; status: "ahead" | "expired" | "closed"; callWall: number | null; putWall: number | null; maxPain: number | null; sign: 1 | -1 | null; wallsWhy: string | null; maxPainWhy: string | null; readAtMs: number | null; /** Set when the side is the Signals map's, with that map's read time; readAtMs is Heatseeker's. */ signMap?: { atMs: number | null } }
export interface DayCard {
  iso: string;
  status: "ahead" | "done" | "closed";
  closedWhy: string | null;
  events: EventIn[];
  /** The price now plus and minus one standard deviation of this day's close, and the middle half of it. */
  priced: { lo: number; hi: number; midLo: number; midHi: number; sigma: number } | null;
  pricedWhy: string | null;
  /** A finished session's real bar. */
  bar: { open: number; high: number; low: number; close: number } | null;
  callWall: number | null; putWall: number | null; maxPain: number | null;
  lowShare: number | null; highShare: number | null;
  /** Upside, chop zone and downside, from the day's own pivots and the plan's and the expiry's levels (shared/periodRead.ts). */
  read: PeriodRead | null;
  /** A finished session (owner review, Sunday, December 20, 2026, R-M9): the plan's levels its bar reached, from its
   *  own high and low; null when the bar or the plan's levels are not read. */
  reached?: ReadLevel[] | null;
}
export interface WeekChart {
  candles: Array<{ iso: string; o: number; h: number; l: number; c: number }>;
  ahead: Array<{ iso: string; lo: number | null; hi: number | null; midLo: number | null; midHi: number | null }>;
  spot: number;
  levels: Array<{ name: string; price: number; tone: "call" | "put" | "hold" | "plain" }>;
  yMin: number; yMax: number;
}

export interface WeekBoard {
  version: string;
  nowMs: number;
  readAtMs: number | null;
  sample: boolean;
  state: GamePlanState;
  notReadWhy: string | null;
  mondayIso: string;
  title: string;
  windowLabel: string;
  spot: number | null;
  plan: GamePlan;
  /** Set when the plan's levels are another week's (staleWeekWhy): levels, ranges, the plan rows and the ladders are not read. */
  modelWhy: string | null;
  chart: WeekChart | null;
  vix: { state: "ok" | "not_read"; why: string | null; closes: Array<{ date: string; close: number }>; last: number | null; change: number | null; lo: number | null; hi: number | null; term: number | null };
  trend: { rows: TrendRow[] };
  levels: { rows: LevelRow[]; expiry: string | null; gridPoints: number; oddsWhy: string | null };
  range: { bands: RangeBand[]; expiry: string | null; why: string | null; pricedMove: { lo: number; hi: number; optionPriced: boolean } | null };
  expiries: { rows: ExpiryRow[]; maxPainAtMs: number | null };
  dayOdds: { table: DayTable | null; why: string | null; passFace: string | null; detail: string };
  days: DayCard[];
  eventsWhy: string | null;
}

/** P(close <= k) on the grid by straight lines between its points; null outside what the grid covers. */
export function cdfAt(points: ReadonlyArray<CdfPoint>, k: number): number | null {
  const pts = points.filter((x) => fin(x.k) && fin(x.p)).slice().sort((a, b) => a.k - b.k);
  if (pts.length < 2 || !fin(k) || k < pts[0].k || k > pts[pts.length - 1].k) return null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (k <= b.k) return Math.max(0, Math.min(1, b.k === a.k ? b.p : a.p + ((k - a.k) / (b.k - a.k)) * (b.p - a.p)));
  }
  return null;
}

/** The chance of a close at or beyond a level, on its far side from the price: above for a level above, below for one below. */
export function levelOdds(points: ReadonlyArray<CdfPoint> | null, price: number, spot: number): { side: "above" | "below"; odds: number | null } {
  const side: "above" | "below" = price >= spot ? "above" : "below";
  const p = points ? cdfAt(points, price) : null;
  return { side, odds: p == null ? null : side === "above" ? 1 - p : p };
}

/**
 * Each remaining session's priced move around the price now: that day's own expiry gives one standard deviation of
 * its close (never scaled from another expiry: a day with no expiry of its own is not read).
 */
export function dayMoves(sessions: readonly string[], terms: ReadonlyArray<{ expiry: string; oneSigma: number }>, spot: number, nowMs: number): Map<string, { lo: number; hi: number; midLo: number; midHi: number; sigma: number }> {
  const out = new Map<string, { lo: number; hi: number; midLo: number; midHi: number; sigma: number }>();
  for (const iso of sessions) {
    if ((sessionCloseMs(iso) ?? 0) <= nowMs) continue;
    const t = terms.find((x) => x.expiry === iso && fin(x.oneSigma) && x.oneSigma > 0);
    if (!t || !fin(spot)) continue;
    const s = t.oneSigma;
    out.set(iso, { lo: spot - s, hi: spot + s, midLo: spot - MIDDLE_HALF_Z * s, midHi: spot + MIDDLE_HALF_Z * s, sigma: s });
  }
  return out;
}

const STACK_STATE: Record<StackIn["alignment"], TrendRow["state"]> = { bull: "up", bear: "down", mixed: "mixed", insufficient: "not_read" };

// The rule and its reason are shared/viewOdds.ts, so the model view and the boards say the same.
export { GRID_NARROW_WHY };
/**
 * The view's grid, only when it reaches the middle half of the closes. A narrower one (seen on the sample's 3 Months:
 * 43% below 7,101 beside a priced move of 7,007 to 7,885) has most of its mass past its own strikes, so its odds
 * contradict the priced move: they are not read, with why, on every card and the image, as the Game plan already says.
 */
export function gridChecked<T extends { cdf: { expiry: string | null; points: CdfPoint[] } | null; oddsWhy: string | null }>(i: T): T {
  return i.cdf?.points?.length && !gridHoldsMiddle(i.cdf.points) ? { ...i, cdf: null, oddsWhy: GRID_NARROW_WHY } : i;
}

/** The board from its inputs. Pure. */
export function buildWeekBoard(given: WeekBoardInputs): WeekBoard {
  const i = gridChecked(given);
  const p = i.plan;
  const modelWhy = i.staleWeek ? staleWeekWhy(i.staleWeek) : null;
  const mondayIso = p.window.key.replace(/^weekly:/, "");
  const cal = [0, 1, 2, 3, 4].map((d) => addDays(mondayIso, d));
  const sessions = cal.filter(isTradingDay);
  const spot = p.spot;
  const bars = i.daily.state === "ok" ? i.daily.value.filter((b) => fin(b.close) && fin(b.high) && fin(b.low) && fin(b.open)).slice().sort((a, b) => (a.date < b.date ? -1 : 1)) : [];
  const closedAt = (iso: string) => (sessionCloseMs(iso) ?? Number.POSITIVE_INFINITY) <= i.nowMs;
  const nextSession = sessions.find((s) => !closedAt(s)) ?? sessions[sessions.length - 1] ?? mondayIso;

  // VIX.
  const vc = i.vix.state === "ok" ? i.vix.value.filter((x) => fin(x.close) && x.close > 0).slice().sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-VIX_SESSIONS) : [];
  const vix: WeekBoard["vix"] = vc.length >= 2
    ? { state: "ok", why: null, closes: vc, last: vc[vc.length - 1].close, change: vc[vc.length - 1].close - vc[vc.length - 2].close, lo: Math.min(...vc.map((x) => x.close)), hi: Math.max(...vc.map((x) => x.close)), term: fin(i.vixTerm) ? i.vixTerm : null }
    : { state: "not_read", why: cleanWhy(i.vix.reason, "Schwab returned too few daily VIX closes"), closes: [], last: null, change: null, lo: null, hi: null, term: fin(i.vixTerm) ? i.vixTerm : null };

  // Trend by timeframe.
  const same = fin(spot) ? Math.max(1, TOUCH_AWAY_PTS / 10) : 1;
  const pivotRow = (tf: "Week" | "Day", per: "week" | "day"): TrendRow => {
    const pv = bars.length ? periodPivots(per, bars, nextSession) : { pivots: null, reason: i.daily.reason ?? "the daily bars were not read" };
    if (!pv.pivots || !fin(spot)) return { tf, state: "not_read", line: null, lineName: "pivot", why: !fin(spot) ? "no price read" : cleanWhy(pv.reason, "no pivot") };
    const d = spot - pv.pivots.p;
    return { tf, state: Math.abs(d) <= same ? "at" : d > 0 ? "above" : "below", line: pv.pivots.p, lineName: "pivot", why: null };
  };
  const stackRow = (tf: "60 min" | "15 min", s: StackIn | null): TrendRow => {
    if (i.stacks.state !== "ok" || !s) return { tf, state: "not_read", line: null, lineName: "13-bar average", why: cleanWhy(i.stacks.reason, "the intraday bars were not read") };
    const st = STACK_STATE[s.alignment];
    return { tf, state: st, line: fin(s.line) ? s.line : null, lineName: "13-bar average", why: st === "not_read" ? "too few bars for the averages" : null };
  };
  const trend = { rows: [pivotRow("Week", "week"), pivotRow("Day", "day"), stackRow("60 min", i.stacks.value?.h1 ?? null), stackRow("15 min", i.stacks.value?.m15 ?? null)] };

  // Week levels and their option-priced odds.
  const pts = modelWhy ? null : i.cdf?.points ?? null;
  const rows: LevelRow[] = [];
  const add = (name: string, price: number | null | undefined, kind: LevelRow["kind"]) => {
    // The hold line, ceiling and floor are each listed even at one price (third review of #382: the 0DTE floor at the
    // hold line's price was missing from the rail); a ladder or pivot level at a listed price is not.
    if (!fin(price) || !fin(spot) || (kind !== "ceiling" && kind !== "hold" && kind !== "floor" && rows.some((r) => Math.abs(r.price - price) < 0.5))) return;
    rows.push({ name, price, kind, ...levelOdds(pts, price, spot) });
  };
  if (!modelWhy) {
    add(planWallNames(p).up, p.ceiling?.price, "ceiling");
    add("Hold line", p.hold?.price, "hold");
    add(planWallNames(p).down, p.floor?.price, "floor");
    const up = p.ladders.up.find((r) => !rows.some((x) => Math.abs(x.price - r.price) < 0.5));
    const dn = p.ladders.down.find((r) => !rows.some((x) => Math.abs(x.price - r.price) < 0.5));
    if (up) add(houseLevelName(up.name), up.price, "ladder");
    if (dn) add(houseLevelName(dn.name), dn.price, "ladder");
  }
  rows.sort((a, b) => b.price - a.price);
  const levels = { rows, expiry: i.cdf?.expiry ?? null, gridPoints: pts?.length ?? 0, oddsWhy: modelWhy ?? (pts ? null : cleanWhy(i.oddsWhy ?? p.bandsWhy, "the week's odds are not option-priced right now")) };

  // Week range.
  const bands = pts ? WEEK_RANGE_COVERAGES.map((c) => centralBand(pts, c)).filter((b): b is RangeBand => !!b) : [];
  const range = { bands, expiry: i.cdf?.expiry ?? null, why: bands.length ? null : pts ? "the option-implied grid does not reach these ranges" : levels.oddsWhy, pricedMove: p.pricedMove && !modelWhy ? { lo: p.pricedMove.lo, hi: p.pricedMove.hi, optionPriced: p.pricedMove.optionPriced } : null };

  // This week's expiries.
  const exRows: ExpiryRow[] = cal.map((iso) => {
    if (!isTradingDay(iso)) return { iso, status: "closed", callWall: null, putWall: null, maxPain: null, sign: null, wallsWhy: `market closed${holidayName(iso) ? `: ${holidayName(iso)}` : ""}`, maxPainWhy: null, readAtMs: null };
    const e = i.expiries.find((x) => x.iso === iso);
    if (closedAt(iso)) return { iso, status: "expired", callWall: null, putWall: null, maxPain: null, sign: null, wallsWhy: "this expiry has settled", maxPainWhy: "this expiry has settled", readAtMs: null };
    if (!e) return { iso, status: "ahead", callWall: null, putWall: null, maxPain: null, sign: null, wallsWhy: "not read", maxPainWhy: "not read", readAtMs: null };
    const ok = e.heat.state === "ok";
    return { iso, status: "ahead", callWall: ok ? e.heat.callWall : null, putWall: ok ? e.heat.putWall : null, ...rowSide(p, iso, ok ? e.heat.sign : null), maxPain: fin(e.maxPain.value) ? e.maxPain.value : null, wallsWhy: ok ? null : cleanWhy(e.heat.reason, "Heatseeker's map was not read"), maxPainWhy: fin(e.maxPain.value) ? null : cleanWhy(e.maxPain.reason, "not read"), readAtMs: e.heat.readAtMs };
  });

  // Day by day.
  const moves = fin(spot) && i.terms.state === "ok" ? dayMoves(sessions, i.terms.value, spot, i.nowMs) : new Map();
  const t = i.timing.table && i.timing.table.weeks > 0 ? i.timing.table : null;
  const days: DayCard[] = cal.map((iso) => {
    const ev = i.events.state === "ok" ? (i.events.value.find((d) => d.iso === iso)?.events ?? []).map((e) => ({ ...e, time: eventTime(e.time), title: houseWords(eventName(e.title)) })).filter((e) => e.title) : [];
    const wd = weekdayOf(iso);
    const ex = exRows.find((r) => r.iso === iso);
    const base = { iso, events: ev, callWall: ex?.callWall ?? null, putWall: ex?.putWall ?? null, maxPain: ex?.maxPain ?? null, lowShare: t ? t.lowShare[wd] : null, highShare: t ? t.highShare[wd] : null, read: null as PeriodRead | null };
    if (!isTradingDay(iso)) return { ...base, status: "closed", closedWhy: cleanWhy(holidayName(iso), "no session"), priced: null, pricedWhy: null, bar: null };
    if (closedAt(iso)) {
      const b = bars.find((x) => x.date === iso);
      // What the session did: its real bar and which of the plan's levels it reached (a past day is never shown as ahead).
      const planLv: ReadLevel[] = modelWhy ? [] : [{ name: planWallNames(p).up, price: p.ceiling?.price }, { name: "Hold line", price: p.hold?.price }, { name: planWallNames(p).down, price: p.floor?.price }].filter((l): l is ReadLevel => fin(l.price));
      const reached = b && planLv.length ? planLv.filter((l) => l.price >= b.low && l.price <= b.high) : null;
      return { ...base, status: "done", closedWhy: null, priced: null, pricedWhy: null, bar: b ? { open: b.open, high: b.high, low: b.low, close: b.close } : null, reached };
    }
    const m = moves.get(iso) ?? null;
    const pricedWhy = m ? null : i.terms.state !== "ok" ? cleanWhy(i.terms.reason, "the option chain's priced moves were not read") : "no expiry of its own was priced for this day";
    // The day's read: its own pivots (or the latest, said so), the plan's levels and the day expiry's walls and max pain.
    const piv = periodPivotLevels("day", bars, iso);
    const lv: ReadLevel[] = [
      ...(modelWhy ? [] : planReadLevels(p)),
      { name: EXPIRY_NAMES.above, price: base.callWall }, { name: EXPIRY_NAMES.below, price: base.putWall }, { name: EXPIRY_NAMES.pain, price: base.maxPain }, ...piv.levels,
    ].filter((l): l is ReadLevel => fin(l.price));
    const read = periodRead({ spot, levels: lv, range: m, rangeWhy: pricedWhy, cdf: modelWhy ? null : i.cdf, expiryIso: iso, levelsFrom: piv.from, latestAsOf: piv.latestAsOf });
    return { ...base, read, status: "ahead", closedWhy: null, priced: m, pricedWhy, bar: null };
  });

  unifyClusters(days.map((d) => d.read));

  // The share image's chart.
  let chart: WeekChart | null = null;
  if (fin(spot)) {
    const past = bars.filter((b) => closedAt(b.date)).slice(-IMAGE_PAST_SESSIONS).map((b) => ({ iso: b.date, o: b.open, h: b.high, l: b.low, c: b.close }));
    const ahead = sessions.filter((s) => !closedAt(s)).map((iso) => { const m = moves.get(iso); return { iso, lo: m?.lo ?? null, hi: m?.hi ?? null, midLo: m?.midLo ?? null, midHi: m?.midHi ?? null }; });
    const own = modelWhy ? [] : [p.ceiling?.price, p.floor?.price, p.hold?.price];
    const core = [spot, ...past.flatMap((c) => [c.h, c.l]), ...ahead.flatMap((a) => [a.lo, a.hi]), ...own].filter(fin);
    const lo = Math.min(...core), hi = Math.max(...core), pad = Math.max(1, (hi - lo) * 0.06);
    const yMin = lo - pad, yMax = hi + pad;
    const wk = exRows.filter((r) => r.status === "ahead").slice(-1)[0];
    const lv: WeekChart["levels"] = [];
    const put = (name: string, price: number | null | undefined, tone: WeekChart["levels"][number]["tone"]) => { if (fin(price) && price >= yMin && price <= yMax) lv.push({ name, price, tone }); };
    if (!modelWhy) { put(planWallNames(p).up, p.ceiling?.price, "plain"); put("Hold line", p.hold?.price, "hold"); put(planWallNames(p).down, p.floor?.price, "plain"); }
    // The expiry's date in full: a wall belongs to one expiry, and the year tells two Decembers apart.
    if (wk) { put(`${EXPIRY_NAMES.above} ${fullDate(wk.iso)}`, wk.callWall, "call"); put(`${EXPIRY_NAMES.below} ${fullDate(wk.iso)}`, wk.putWall, "put"); put(`${EXPIRY_NAMES.pain} ${fullDate(wk.iso)}`, wk.maxPain, "plain"); }
    const wp = trend.rows[0];
    if (wp.line != null) put("Week pivot", wp.line, "plain");
    chart = { candles: past, ahead, spot, levels: lv, yMin, yMax };
  }

  return {
    version: WEEK_BOARD_VERSION, nowMs: i.nowMs, readAtMs: p.readAtMs, sample: i.sample, state: p.state, notReadWhy: p.state === "not_read" ? cleanWhy(p.notReadWhy, "the Week view was not built") : null,
    mondayIso, title: weekTitle(mondayIso), windowLabel: p.window.label, spot: fin(spot) ? spot : null, plan: p, modelWhy, chart, vix, trend, levels, range,
    expiries: { rows: exRows, maxPainAtMs: i.maxPainAtMs }, dayOdds: { table: t, why: t ? null : cleanWhy(i.timing.reason, "the history was not read"), passFace: i.timing.passFace ? cleanWhy(i.timing.passFace) : null, detail: cleanWhy(i.timing.detail, "") },
    days, eventsWhy: i.events.state === "ok" ? null : cleanWhy(i.events.reason, "the calendar was not read"),
  };
}

// ── The cards' words ────────────────────────────────────────────────────────

export type Tone = "call" | "put" | "up" | "down" | "warn" | "muted";
export interface Cell { t: string; tone?: Tone; /** A rate or odds figure (the card states its n or that it is option-priced). */ odds?: boolean }
export interface Face {
  id: string;
  title: string;
  sub: string | null;
  chips: string[];
  /** Column names over the rows, when the rows are a table. */
  head: string[] | null;
  rows: Cell[][];
  notes: string[];
  notRead: string | null;
  /** The set the face's levels belong to, for its chip (shared/levelBook.ts). */
  set?: SetRef | null;
  /** The same when they come from the plan: one chip a set (shared/modelLevelWords.ts). */
  sets?: LevelSetGroup[];
  /** How the face's odds figures are backed: counted over n, or priced by options for one expiry. */
  odds: { basis: "counted"; n: number } | { basis: "option-priced"; expiry: string | null } | null;
  /** Closes for the small line under the VIX face. */
  spark?: number[];
}

const STATE_CHIP: Record<GamePlanState, string | null> = { ok: null, partial: null, last_session: "last session", closed: "closed", stale: "stale", not_read: "not read" };
const face = (id: string, title: string, f: Partial<Face> = {}): Face => ({ id, title, sub: null, chips: [], head: null, rows: [], notes: [], notRead: null, odds: null, ...f });
const chipsOf = (b: WeekBoard) => [...(STATE_CHIP[b.state] ? [STATE_CHIP[b.state] as string] : []), ...(b.sample ? ["sample data"] : [])];
const dash = "–";
const wdShort = (iso: string) => `${DAY_SHORT[weekdayOf(iso)] ?? ""} ${md(iso)}`;
const TREND_WORD: Record<TrendRow["state"], string> = { above: "above", below: "below", at: "at", up: "up", down: "down", mixed: "mixed", not_read: "not read" };
const trendTone = (s: TrendRow["state"]): Tone | undefined => (s === "above" || s === "up" ? "up" : s === "below" || s === "down" ? "down" : "muted");

export interface WeekFaces { vix: Face; trend: Face; levels: Face; range: Face; expiries: Face; dayodds: Face; days: { title: string; sub: string; cards: Face[] } }

/**
 * A finished day's levels reached: "Reached Ceiling 7,350, Hold line 7,321, against the plan's current levels", or
 * not read. The plan's levels are its current read, not the ones in force that day (review of #382), so the line says
 * so every time.
 */
export function reachedLine(d: Pick<DayCard, "reached" | "bar">, short = false): string {
  if (!d.bar || d.reached == null) return "Levels reached not read";
  if (!d.reached.length) return short ? "No plan level reached (the plan's current levels)" : "Reached no plan level, against the plan's current levels";
  return `Reached ${d.reached.map((l) => (short ? l.name : `${l.name} ${px(l.price)}`)).join(", ")}${short ? " (the plan's current levels)" : ", against the plan's current levels"}`;
}

/** Every card's face, as the tab draws it and as the share image draws it. At most WEEK_FACE_WORDS words each (tested). */
export function weekFaces(b: WeekBoard): WeekFaces {
  const chips = chipsOf(b);
  const dead = b.state === "not_read" ? `Not read: ${shortWhy(b.notReadWhy)}` : null;
  const yr = weekSpan(b.mondayIso);

  const v = b.vix;
  const vix = v.state !== "ok" || v.last == null
    ? face("models-week-vix", "VIX", { chips, notRead: `Not read: ${shortWhy(v.why)}` })
    : face("models-week-vix", "VIX", {
      chips, sub: `Daily closes to ${fullDate(v.closes[v.closes.length - 1].date)}`, spark: v.closes.map((x) => x.close),
      rows: [
        [{ t: "Last" }, { t: v.last.toFixed(2) }],
        [{ t: "Change" }, { t: `${(v.change ?? 0) >= 0 ? "+" : "−"}${Math.abs(v.change ?? 0).toFixed(2)}`, tone: (v.change ?? 0) > 0 ? "warn" : "muted" }],
        [{ t: `${v.closes.length}-session range` }, { t: `${(v.lo as number).toFixed(2)}–${(v.hi as number).toFixed(2)}` }],
        ...(v.term != null ? [[{ t: "VIX3M over VIX" }, { t: v.term.toFixed(2) }]] : []),
      ],
    });

  const trend = dead ? face("models-week-trend", "Trend by timeframe", { chips, notRead: dead }) : face("models-week-trend", "Trend by timeframe", {
    chips, sub: b.spot != null ? `SPX ${px(b.spot)}, ${readWhenYear(b.readAtMs, b.nowMs)}` : null,
    rows: b.trend.rows.map((r) => [{ t: r.tf }, { t: sentence(TREND_WORD[r.state]), tone: trendTone(r.state) }, { t: r.line != null ? `${r.tf === "Week" || r.tf === "Day" ? "Pivot" : "Line"} ${px(r.line)}` : dash, tone: "muted" as Tone }]),
  });

  const L = b.levels;
  // The plan's levels are another week's (Friday after the close): said in full, with the date and its year.
  const stale = b.modelWhy ? `Not read: ${b.modelWhy}` : null;
  const levels = dead || stale ? face("models-week-levels", "Week levels and odds", { chips, notRead: dead ?? stale }) : face("models-week-levels", "Week levels and odds", {
    chips,
    sub: L.oddsWhy ? `Odds not read: ${shortWhy(L.oddsWhy, 6)}` : `Chance of the close, option-priced${L.expiry ? `, ${fullDate(L.expiry)}` : ""}`,
    rows: L.rows.map((r) => [{ t: r.name }, { t: px(r.price) }, r.odds != null ? { t: `${pc(r.odds)} ${r.side}`, odds: true } : { t: dash, tone: "muted" as Tone }]),
    notes: L.rows.length ? [] : ["No level read for the week"],
    sets: L.rows.length ? planSetGroups(b.plan) : [],
    odds: L.oddsWhy ? null : { basis: "option-priced", expiry: L.expiry },
  });

  const R = b.range;
  const range = dead || stale ? face("models-week-range", "Week range", { chips, notRead: dead ?? stale }) : face("models-week-range", "Week range", {
    chips,
    sub: R.bands.length ? `Share of closes inside, option-priced${R.expiry ? `, ${fullDate(R.expiry)}` : ""}` : `Ranges not read: ${shortWhy(R.why, 6)}`,
    rows: [
      ...R.bands.map((x) => [{ t: `${Math.round(x.coverage * 100)}%`, odds: true }, { t: span(x.lo, x.hi) }]),
      ...(R.pricedMove ? [[{ t: R.pricedMove.optionPriced ? "Priced move" : "VIX estimate" }, { t: span(R.pricedMove.lo, R.pricedMove.hi) }]] : []),
    ],
    odds: R.bands.length ? { basis: "option-priced", expiry: R.expiry } : null,
  });

  const anyExp = b.expiries.rows.some((r) => r.callWall != null || r.putWall != null || r.maxPain != null);
  const expiries = dead ? face("models-week-expiries", "This week's expiries", { chips, notRead: dead }) : face("models-week-expiries", "This week's expiries", {
    chips, sub: yr,
    head: anyExp ? ["Expiry", EXPIRY_NAMES.below, EXPIRY_NAMES.above, EXPIRY_NAMES.pain, "Gamma"] : null,
    rows: anyExp ? b.expiries.rows.map((r) => [
      { t: wdShort(r.iso), tone: r.status === "ahead" ? undefined : "muted" as Tone },
      { t: r.putWall != null ? px(r.putWall) : dash, tone: "put" as Tone }, { t: r.callWall != null ? px(r.callWall) : dash, tone: "call" as Tone },
      { t: r.maxPain != null ? px(r.maxPain) : dash },
      { t: r.status === "closed" ? "closed" : r.status === "expired" ? "settled" : r.sign === 1 ? "long" : r.sign === -1 ? "short" : dash, tone: r.sign === -1 ? "warn" as Tone : "muted" as Tone },
    ]) : [],
    set: anyExp ? { set: "expiryMap", takenAtMs: b.expiries.rows.find((r) => r.readAtMs != null)?.readAtMs ?? null } : null,
    notRead: anyExp ? null : `Not read: ${shortWhy(b.expiries.rows.find((r) => r.status === "ahead")?.wallsWhy ?? "no expiry left this week")}`,
  });

  const T = b.dayOdds.table;
  const dayodds = !T ? face("models-week-dayodds", "Week low and high day odds", { chips, notRead: `Not read: ${shortWhy(b.dayOdds.why)}` }) : face("models-week-dayodds", "Week low and high day odds", {
    chips, sub: `n=${n0(T.weeks)} weeks, ${T.firstWeek ? fullDate(T.firstWeek) : "n/a"} to ${T.lastWeek ? fullDate(T.lastWeek) : "n/a"}`,
    head: ["", "Mon", "Tue", "Wed", "Thu", "Fri"],
    rows: [
      [{ t: "Low" }, ...[1, 2, 3, 4, 5].map((d) => ({ t: pc(T.lowShare[d]), odds: true }))],
      [{ t: "High" }, ...[1, 2, 3, 4, 5].map((d) => ({ t: pc(T.highShare[d]), odds: true }))],
    ],
    notes: ["Past counts, not a forecast.", b.sample ? "Simulated history." : b.dayOdds.passFace ?? "No day beat chance in the test."],
    odds: { basis: "counted", n: T.weeks },
  });

  const cards = b.days.map((d): Face => {
    const title = `${DAY_SHORT[weekdayOf(d.iso)]}, ${fullDate(d.iso)}`;
    const id = `models-week-day-${d.iso}`;
    if (d.status === "closed") return face(id, title, { chips: ["closed"], notes: [`Market closed: ${shortWhy(d.closedWhy, 5)}`] });
    // One layout for every day: above, the chop zone and below, then the day's first event in Eastern time.
    const ev = eventLine(d.events, b.eventsWhy);
    if (d.status === "done") {
      const rows: Cell[][] = d.bar ? [[{ t: "Close" }, { t: px(d.bar.close) }], [{ t: "Range" }, { t: span(d.bar.low, d.bar.high) }], [{ t: reachedLine(d) }], [{ t: ev, tone: "muted" }]] : [[{ t: "Session bar not posted yet" }], [{ t: ev, tone: "muted" }]];
      return face(id, title, { chips: ["done"], rows });
    }
    const r = d.read;
    const L = r ? readLines(r) : null;
    const rows: Cell[][] = L ? [[{ t: L.above }], [{ t: L.chop }], [{ t: L.below }], [{ t: ev, tone: "muted" }]] : [[{ t: `Not read: ${shortWhy(d.pricedWhy ?? "no read", 6)}` }], [{ t: ev, tone: "muted" }]];
    const notes = r && r.why ? [`Priced range not read: ${shortWhy(r.why, 6)}`] : [];
    return face(id, title, { rows, notes });
  });

  return { vix, trend, levels, range, expiries, dayodds, days: { title: "Day by day", sub: yr, cards: dead ? [] : cards } };
}

/** Every string of a face, in reading order (the word budget and the banned-word check read this). */
export function faceStrings(f: Face): string[] {
  return [f.title, f.sub ?? "", ...f.chips, f.set ? levelSetLabel(f.set.set) : "", setGroupsText(f.sets), ...(f.head ?? []), ...f.rows.flatMap((r) => r.map((c) => c.t)), ...f.notes, f.notRead ?? ""].filter(Boolean);
}
export const faceWords = (f: Face) => wordCount(faceStrings(f).join(" "));

const whenAt = (ms: number | null, nowMs: number) => readWhenYear(ms, nowMs);
const SAMPLE_LINE = "Sample edition: every number here is from the simulated market, not real prices.";

/** Each card's Details, in plain sentences (also its Copy for AI details). */
export function weekDetails(b: WeekBoard): Record<WeekCard, string[]> {
  const head = `${b.title}. Read ${b.readAtMs != null ? etFullLabel(b.readAtMs) : "time not stated"}. Schwab is the only source for prices and option chains.${b.sample ? ` ${SAMPLE_LINE}` : ""}`;
  const dead = b.state === "not_read" ? [`Not read: ${b.notReadWhy}.`] : [];
  // After Friday's close (and on a holiday Friday) the board is already next week's while the model is still last week's.
  const staleLine = b.modelWhy ? [`Not read: ${b.modelWhy}. The board is titled for the week ahead, and the Week view moves to it at midnight Eastern after the week's last session; until then its levels, ladders, priced move and odds belong to the week that ended, so none is shown here.`] : [];
  const gap = (part: string) => { const g = WEEK_BOARD_GAPS.find((x) => x.part.startsWith(part)); return g ? `Not built: ${g.part.charAt(0).toLowerCase()}${g.part.slice(1)}, because ${g.why}.` : ""; };
  const v = b.vix;
  const vix = [
    head,
    v.state === "ok" ? `Schwab's daily $VIX closes, the last ${v.closes.length} sessions: from ${fullDate(v.closes[0].date)} to ${fullDate(v.closes[v.closes.length - 1].date)}. The change is the last close against the one before it.` : `VIX history not read: ${v.why}.`,
    v.term != null ? `VIX3M over VIX is ${v.term.toFixed(3)}: above 1, three-month volatility is priced over one-month volatility, the usual calm shape; under 1, near-term fear is priced higher.` : "VIX3M over VIX was not read.",
    gap("A forward band"),
  ];
  const trend = [
    head, ...dead,
    ...b.trend.rows.map((r) => r.state === "not_read"
      ? `${r.tf}: not read (${r.why}).`
      : r.tf === "Week" || r.tf === "Day"
        ? `${r.tf}: the price is ${TREND_WORD[r.state]} the ${r.tf.toLowerCase()}'s floor pivot ${px(r.line as number)} (the prior ${r.tf.toLowerCase()}'s high, low and close averaged, from Schwab's daily bars).`
        : `${r.tf}: ${TREND_WORD[r.state]}. "Up" means the last close sits above a 13-bar average that sits above the 15, 20 and 21-bar averages; "down" is the reverse; anything else is mixed.${r.line != null ? ` The 13-bar average is ${px(r.line)}.` : ""}`),
    "Two measures on purpose: pivots for the week and the day, moving-average stacks for 60 and 15 minutes. Each row names its own; they are not blended into one score and can disagree.",
    "A description of where the price sits now, not a forecast.",
  ];
  const L = b.levels;
  const levels = b.modelWhy ? [head, ...dead, ...staleLine] : [
    head, ...dead,
    L.oddsWhy ? `Odds not read: ${L.oddsWhy}.` : `Odds are option-priced (risk-neutral, not a forecast): the share of the option-implied distribution of the close${L.expiry ? ` on ${fullDate(L.expiry)}` : ""} at or beyond each level, on its far side from the price, read off the same ${L.gridPoints}-point grid the Game plan's bands come from. They are not counted from past weeks, so they carry an expiry, not an n.`,
    ...L.rows.map((r) => `${r.name} ${px(r.price)}: ${r.odds != null ? `${pc(r.odds)} of the distribution closes at or ${r.side} it` : "outside what the grid covers, so no odds"}.`),
    `${planWallNames(b.plan).up}, ${planWallNames(b.plan).down.toLowerCase()} and hold line come from ${b.plan.levelsFrom ?? "the model"}; the other rows are the nearest ladder level each way.`,
    gap("Odds that a level is touched"),
  ];
  const R = b.range;
  const range = b.modelWhy ? [head, ...dead, ...staleLine] : [
    head, ...dead,
    R.bands.length ? `Option-priced (risk-neutral, not a forecast): the central share of the distribution of the close${R.expiry ? ` on ${fullDate(R.expiry)}` : ""}. ${R.bands.map((x) => `${Math.round(x.coverage * 100)}% between ${px(x.lo)} and ${px(x.hi)}`).join("; ")}.` : `Ranges not read: ${R.why}.`,
    R.pricedMove ? `Priced move ${px(R.pricedMove.lo)} to ${px(R.pricedMove.hi)}: the price now plus and minus one standard deviation of the week's close (${R.pricedMove.optionPriced ? "option-priced" : "an estimate from the VIX, not option-priced"}).` : "Priced move not read.",
    "These are ranges for the close, not for the week's high or low.",
  ];
  const expiries = [
    head, ...dead,
    `${EXPIRY_NAMES.above}, ${EXPIRY_WORDS.below} and the dealer gamma sign are Heatseeker's, for that one expiry, except where a row says its sign is the Signals map's; the ${EXPIRY_WORDS.below} is the opposite kind of level to a floor. ${EXPIRY_NAMES.pain} is Outlook's, from open interest. Two tools, so they can differ; neither is adjusted to match the other. The ${planWallNames(b.plan).up.toLowerCase()} and ${planWallNames(b.plan).down.toLowerCase()} elsewhere are the view's levels, a third measure.`,
    ...b.expiries.rows.map((r) => `${wdShort(r.iso)}, ${r.iso.slice(0, 4)}: ${r.status === "closed" ? r.wallsWhy : r.status === "expired" ? "settled; its chain is no longer listed" : `${EXPIRY_WORDS.below} ${r.putWall != null ? px(r.putWall) : "n/a"}, ${EXPIRY_WORDS.above} ${r.callWall != null ? px(r.callWall) : "n/a"}${r.wallsWhy ? ` (not read: ${r.wallsWhy})` : ` (${whenAt(r.readAtMs, b.nowMs)})`}; ${EXPIRY_WORDS.pain} ${r.maxPain != null ? px(r.maxPain) : `n/a (${r.maxPainWhy})`}; ${dealerFace(r.sign).toLowerCase()}${r.signMap ? ` (the Signals map of this expiry, ${whenAt(r.signMap.atMs, b.nowMs)})` : ""}`}.`),
    "Long gamma: dealer hedging tends to slow moves. Short gamma: it tends to speed them up. A model convention (calls dealer-long, puts dealer-short), not observed positions.",
  ];
  const T = b.dayOdds.table;
  const dayodds = [
    head,
    T ? `Of ${n0(T.weeks)} complete weeks (a week still in progress is left out; weeks of ${T.firstWeek ? fullDate(T.firstWeek) : "n/a"} to ${T.lastWeek ? fullDate(T.lastWeek) : "n/a"}, Schwab daily $SPX bars), the share whose low, and whose high, fell on each weekday. A count of what happened, not a forecast.` : `Not read: ${b.dayOdds.why}.`,
    ...(T ? [
      `Week low: ${[1, 2, 3, 4, 5].map((d) => `${DAY_SHORT[d]} ${pc(T.lowShare[d])} (${n0(T.lowCount[d])} of ${n0(T.weeks)}; chance ${pc(T.lowChance[d])})`).join(", ")}.`,
      `Week high: ${[1, 2, 3, 4, 5].map((d) => `${DAY_SHORT[d]} ${pc(T.highShare[d])} (${n0(T.highCount[d])} of ${n0(T.weeks)}; chance ${pc(T.highChance[d])})`).join(", ")}.`,
      "Each share is rounded to a whole percent, so a row may not sum to 100. When two days tie for the week's high or low, the earlier day is counted.",
      "\"Chance\" is the share of every possible order of each week's own days that puts the extreme on that weekday. Monday and Friday sit at the ends of the week, so they hold more highs and lows than the middle days with no timing effect at all; compare each share with its chance, not with 20%.",
    ] : []),
    b.dayOdds.detail,
    gap("Odds for each day"),
  ];
  const days = [
    head, ...dead,
    `Each day: Upside lists the levels over the price, nearest first, up to the top of that day's priced range; Downside lists those under it down to the range bottom. The priced range is the price now plus and minus one standard deviation of that day's close, from that day's own expiry's at-the-money straddle; nothing is scaled from another day. The chop zone runs between the nearest level below and above the price inside the range, where price has tended to stall; its chance of a close inside is shown only on the day whose expiry the week's option-implied distribution is for. Levels: the day's floor pivots (Pivot, R1, S1, R2, S2 from the prior session; a later day whose prior session has not traded uses the latest pivots, said so), the plan's ${planWallNames(b.plan).up}, Hold line and ${planWallNames(b.plan).down}, and that expiry's ${EXPIRY_NAMES.above}, ${EXPIRY_NAMES.below} and ${EXPIRY_NAMES.pain}.`,
    ...b.days.map((d) => {
      const lead = `${longDay(d.iso, true)}:`;
      if (d.status === "closed") return `${lead} market closed (${d.closedWhy}).`;
      const ev = d.events.length ? `events ${d.events.map((e) => `${e.title} ${e.time}${e.estimated ? " (date estimated by a cadence rule)" : ""}`).join("; ")}` : b.eventsWhy ? `events not read (${b.eventsWhy})` : "no event listed";
      if (d.status === "done") return `${lead} session finished${d.bar ? `: open ${px(d.bar.open)}, high ${px(d.bar.high)}, low ${px(d.bar.low)}, close ${px(d.bar.close)}; ${reachedLine(d).toLowerCase()} (the plan's current levels against the session's high and low)` : "; its daily bar is not posted yet"}; ${ev}.`;
      const r = d.read;
      const L = r ? readLines(r, { names: true }) : null;
      return `${lead} ${d.priced ? `priced range ${px(d.priced.lo)} to ${px(d.priced.hi)} (one standard deviation, ${Math.round(d.priced.sigma)} points)` : `priced range not read (${d.pricedWhy})`}. ${L ? `${L.above}. ${L.chop}${r?.chop?.odds != null && r.chop.expiry ? ` (option-priced, ${fullDate(r.chop.expiry)} expiry)` : ""}. ${L.below}. ${r?.levelsFrom}.` : ""} ${EXPIRY_NAMES.above} ${d.callWall != null ? px(d.callWall) : "n/a"}, ${EXPIRY_WORDS.below} ${d.putWall != null ? px(d.putWall) : "n/a"}, ${EXPIRY_WORDS.pain} ${d.maxPain != null ? px(d.maxPain) : "n/a"}; ${ev}.`;
    }),
    "Events come from the official BLS and BEA calendars, the Federal Reserve's schedule and an exchange calendar; an estimated date says so.",
    FED_TENTATIVE,
    gap("A path close"), gap("Hold and fail levels"),
  ];
  const clean = (xs: string[]) => xs.filter(Boolean);
  return { "models-week-vix": clean(vix), "models-week-trend": clean(trend), "models-week-levels": clean(levels), "models-week-range": clean(range), "models-week-expiries": clean(expiries), "models-week-dayodds": clean(dayodds), "models-week-days": clean(days) };
}

export interface WeekAi { title: string; order: number; read: string; states: string[]; figures: Array<{ label: string; value: string; n?: number | null; tag?: string | null }> }

/** Each card's Copy for AI block (its details are weekDetails). */
export function weekAi(b: WeekBoard): Record<WeekCard, WeekAi> {
  const f = weekFaces(b);
  const states = [b.state.replace(/_/g, " "), ...(b.sample ? ["sample data"] : [])];
  const read = (x: Face) => faceStrings(x).join(" · ");
  const T = b.dayOdds.table;
  const mk = (title: string, order: number, x: Face, figures: WeekAi["figures"] = []): WeekAi => ({ title, order, read: read(x), states: x.notRead ? [...states, "not read"] : states, figures });
  return {
    "models-week-vix": mk("VIX (week board)", 5, f.vix, b.vix.last != null ? [{ label: "VIX last daily close", value: b.vix.last.toFixed(2) }] : []),
    "models-week-trend": mk("Trend by timeframe (week board)", 6, f.trend, b.trend.rows.filter((r) => r.line != null).map((r) => ({ label: `${r.tf} ${r.lineName}`, value: px(r.line as number), tag: TREND_WORD[r.state] }))),
    "models-week-levels": mk("Week levels and odds (week board)", 7, f.levels, b.levels.rows.map((r) => ({ label: `${r.name} ${px(r.price)}, close at or ${r.side}`, value: r.odds != null ? pc(r.odds) : "n/a", tag: r.odds != null ? `option-priced${b.levels.expiry ? `, expiry ${fullDate(b.levels.expiry)}` : ""}` : "not read" }))),
    "models-week-range": mk("Week range (week board)", 8, f.range, b.range.bands.map((x) => ({ label: `Central ${Math.round(x.coverage * 100)}% of the close`, value: `${px(x.lo)} to ${px(x.hi)}`, tag: "option-priced" }))),
    "models-week-expiries": mk("This week's expiries (week board)", 9, f.expiries, b.expiries.rows.filter((r) => r.status === "ahead").flatMap((r) => [
      ...(r.callWall != null ? [{ label: `${EXPIRY_NAMES.above} ${fullDate(r.iso)}`, value: px(r.callWall), tag: "Heatseeker" }] : []),
      ...(r.putWall != null ? [{ label: `${EXPIRY_NAMES.below} ${fullDate(r.iso)}`, value: px(r.putWall), tag: "Heatseeker" }] : []),
      ...(r.maxPain != null ? [{ label: `${EXPIRY_NAMES.pain} ${fullDate(r.iso)}`, value: px(r.maxPain), tag: "Outlook" }] : []),
    ])),
    "models-week-dayodds": mk("Week low and high day odds (week board)", 10, f.dayodds, T ? [1, 2, 3, 4, 5].flatMap((d) => [
      { label: `Week low on ${DAY_SHORT[d]}`, value: pc(T.lowShare[d]), n: T.weeks, tag: "count of past weeks" },
      { label: `Week high on ${DAY_SHORT[d]}`, value: pc(T.highShare[d]), n: T.weeks, tag: "count of past weeks" },
    ]) : []),
    "models-week-days": { title: "Day by day (week board)", order: 11, read: f.days.cards.map(read).join(" | ") || "not read", states, figures: [] },
  };
}

// ── The share image ─────────────────────────────────────────────────────────

/** The share card's chart: the week's daily candles, the option-priced bands, each day's priced box, the routes and the levels. */
export function weekShareChart(b: WeekBoard): ShareChart | null {
  const c = b.chart;
  if (!c || b.spot == null) return null;
  const p = b.plan;
  // Every level the picture names: the plan's three, the week's last expiry's walls and max pain, the week pivot, and
  // each level the day cards name (review of #382: a card's chop edges and ladder levels were not on the chart). The
  // chart keeps what falls near the candles and bands; a far level is an edge tag (shared/shareChart.ts).
  const lv: ShareLevel[] = [];
  const put = (name: string, price: number | null | undefined, tone: ShareLevel["tone"], style: ShareLevel["style"], card = false) => {
    if (!fin(price)) return;
    const same = lv.find((l) => Math.abs(l.price - price) < 0.5 && l.name === name);
    if (same) { if (card) same.card = true; return; }
    lv.push({ name, price, tone, style, ...(card ? { card } : {}) });
  };
  if (!b.modelWhy) { put("Hold line", p.hold?.price, "hold", "solid"); put(planWallNames(p).up, p.ceiling?.price, "plain", "solid"); put(planWallNames(p).down, p.floor?.price, "plain", "solid"); }
  const wk = b.expiries.rows.filter((r) => r.status === "ahead").slice(-1)[0];
  if (wk) { put(`${EXPIRY_NAMES.above} ${fullDate(wk.iso)}`, wk.callWall, "call", "dashed"); put(`${EXPIRY_NAMES.below} ${fullDate(wk.iso)}`, wk.putWall, "put", "dashed"); put(`${EXPIRY_NAMES.pain} ${fullDate(wk.iso)}`, wk.maxPain, "pain", "dashed"); }
  for (const l of readChartLevels(b.days.map((d) => ({ read: d.read, expiryIso: d.iso })), "Day", wk?.iso ?? null)) put(l.name, l.price, isPivotName(l.name) ? "pivot" : "plain", isPivotName(l.name) ? "dotted" : "solid", true);
  const wp = b.trend.rows[0];
  if (wp.line != null) put("Week pivot", wp.line, "pivot", "dotted");
  const first = c.ahead[0];
  const next = first ? b.days.find((d) => d.iso === first.iso)?.priced ?? null : null;
  return buildShareChart({
    nowMs: b.nowMs, spot: b.spot, candles: c.candles.map((k) => ({ ms: Date.parse(`${k.iso}T17:00:00Z`), iso: k.iso, o: k.o, h: k.h, l: k.l, c: k.c })), candleKind: "daily",
    projStartMs: b.nowMs, endIso: p.window.endIso,
    bands: b.modelWhy ? [] : b.range.bands, bandsExpiry: b.range.expiry, bandsWhy: b.modelWhy ?? b.range.why,
    boxes: c.ahead.filter((a) => a.lo != null && a.hi != null && a.midLo != null && a.midHi != null).map((a) => ({ iso: a.iso, lo: a.lo as number, hi: a.hi as number, midLo: a.midLo as number, midHi: a.midHi as number })),
    nested: first && next && first.iso < p.window.endIso ? [{ label: first.iso === etDate(b.nowMs) ? "Today" : `Next session ${DAY_SHORT[weekdayOf(first.iso)]} ${fullDate(first.iso)}`, iso: first.iso, lo: next.lo, hi: next.hi }] : [],
    routes: b.modelWhy ? [] : planRoutesOf(p), levels: lv,
    current: `Week to ${DAY_SHORT[weekdayOf(p.window.endIso)] ?? ""} ${fullDate(p.window.endIso)}`.trim(), wallsIso: wk?.iso ?? null,
  });
}

/** The up, base and down routes through the plan's levels, from the price to the priced move's edges (shared/modelFractal.ts pivotRoutes). */
export function planRoutesOf(p: Pick<GamePlan, "spot" | "pricedMove" | "ladders" | "ceiling" | "floor" | "hold">): Route[] {
  if (!fin(p.spot) || !p.pricedMove) return [];
  const lv = [...p.ladders.up, ...p.ladders.down].map((r) => ({ kind: r.kind, price: r.price }));
  for (const [k, x] of [["callWall", p.ceiling?.price], ["putWall", p.floor?.price], ["zeroGamma", p.hold?.price]] as const) if (fin(x) && !lv.some((l) => Math.abs(l.price - x) < 0.5)) lv.push({ kind: k, price: x });
  return pivotRoutes(p.spot, routeLevels(lv, p.spot), { bull: p.pricedMove.hi, base: p.spot, bear: p.pricedMove.lo });
}

/**
 * The plan's levels a period card reads, by name: the hold line, ceiling and floor, then every ladder level (Prior-day
 * high, Second pin...). Review of #382: the cards read only the first three, so a day said "no level to 7,562" above a
 * ladder that listed 7,557 on the same image.
 */
export function planReadLevels(p: Pick<GamePlan, "ceiling" | "floor" | "hold" | "ladders" | "levelsFrom">): Array<{ name: string; price: number | null | undefined }> {
  return [{ name: planWallNames(p).up, price: p.ceiling?.price }, { name: "Hold line", price: p.hold?.price }, { name: planWallNames(p).down, price: p.floor?.price },
    ...[...p.ladders.up, ...p.ladders.down].map((r) => ({ name: houseLevelName(r.name), price: r.price }))];
}

const stateChips = (state: GamePlanState) => (STATE_CHIP[state] && STATE_CHIP[state] !== "not read" ? [STATE_CHIP[state] as string] : []);

/** The bottom strip's title on the Week picture: what each line of a day is. */
export const STRIP_TITLE_DAYS = "Day by day: levels up and down inside each day's priced range (one standard deviation), and the chop zone between them";
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The share card of the week (the 16:9 card by default; "full" for the 2000 by 1300 picture). */
export function weekImageSpec(b: WeekBoard, format: ShareFormat = "card"): ShareCardSpec {
  const F = SHARE_FORMATS[format];
  const p = b.plan;
  const dead = b.state === "not_read" ? `Not read: ${shortWhy(b.notReadWhy)}` : null;
  const stale = b.modelWhy ? `Not read: ${b.modelWhy}` : null;
  const range = weekSpan(b.mondayIso);
  const L = b.levels;
  const wn = planWallNames(b.plan), key = [wn.up, "Hold line", wn.down];
  const levelRows = [...L.rows.filter((r) => key.includes(r.name)), ...L.rows.filter((r) => !key.includes(r.name))].slice(0, 3).sort((x, y) => y.price - x.price);
  const wk = b.expiries.rows.filter((r) => r.status === "ahead").slice(-1)[0] ?? null;
  const T = b.trend.rows;
  const blocks = {
    levels: { label: "Key levels", sub: L.oddsWhy || !L.expiry ? `close odds not read: ${shortWhy(L.oddsWhy ?? "no option-priced grid", 6)}` : `close odds, ${fullDate(L.expiry)}`, notRead: dead ?? stale ?? (levelRows.length ? null : "No level read for the week"),
      rows: levelRows.map((r) => ({ name: r.name, value: px(r.price), note: r.odds != null ? `close ${r.side} ${pc(r.odds)}` : null, tone: r.kind === "hold" ? "accent" as const : undefined })) },
    range: { label: b.range.bands.length || b.range.pricedMove?.optionPriced ? "Priced range" : "Estimated range", sub: b.range.expiry && b.range.bands.length ? `option-priced, ${fullDate(b.range.expiry)}` : b.range.bands.length || b.range.pricedMove?.optionPriced ? "option-priced" : "from VIX",
      notRead: dead ?? stale ?? (b.range.bands.length || b.range.pricedMove ? null : `Not read: ${shortWhy(b.range.why, 6)}`),
      rows: b.range.bands.length ? b.range.bands.map((x) => ({ name: `Central ${Math.round(x.coverage * 100)}%`, value: span(x.lo, x.hi) })) : b.range.pricedMove ? [{ name: "One standard deviation", value: span(b.range.pricedMove.lo, b.range.pricedMove.hi) }] : [] },
    trend: { label: "Trend", sub: "against pivots and 13-bar averages", compact: true, notRead: dead, rows: T.map((r) => ({ name: r.tf, value: sentence(TREND_WORD[r.state]), note: r.line != null ? `${r.tf === "Week" || r.tf === "Day" ? "pivot" : "line"} ${px(r.line)}` : null, tone: r.state === "above" || r.state === "up" ? "up" as const : r.state === "below" || r.state === "down" ? "down" as const : "muted" as const })) },
    walls: { label: "Expiry levels", sub: wk ? `${DAY_SHORT[weekdayOf(wk.iso)]} ${fullDate(wk.iso)} expiry` : null, notRead: dead ?? (wk && (wk.callWall != null || wk.putWall != null || wk.maxPain != null) ? null : `Not read: ${shortWhy(wk?.wallsWhy ?? "no expiry left this week")}`),
      rows: wk ? [{ name: EXPIRY_NAMES.above, value: wk.callWall != null ? px(wk.callWall) : dash, tone: "call" as const }, { name: EXPIRY_NAMES.below, value: wk.putWall != null ? px(wk.putWall) : dash, tone: "put" as const }, { name: EXPIRY_NAMES.pain, value: wk.maxPain != null ? px(wk.maxPain) : dash }] : [] },
  } satisfies Record<string, RailBlock>;
  // Four blocks on both formats (review of #382: the owner's reference had the trend): the trend compact, two to a line.
  const rail: RailBlock[] = [blocks.trend, blocks.levels, blocks.range, blocks.walls];
  // One structure for every day (owner, Monday, December 14, 2026, 2:41 AM ET): up, the chop zone, down, the event.
  // Every day prints its own Up, chop zone (with its chance) and Down, even when they match the day before (third
  // review of #382: a short "Levels as Mon" card dropped the chance).
  const cards: StripCard[] = b.days.map((d) => {
    const label = `${DAY_SHORT[weekdayOf(d.iso)]} ${md(d.iso)}`;
    const tag = d.status === "closed" ? null : earlyCloseTag(d.iso);
    const ev: StripLine = { t: eventLine(d.events, b.eventsWhy, { short: true }), tone: "muted", kind: "event" };
    if (d.status === "closed") return { label, lines: [{ t: "Market closed", value: "Closed", kind: "main", tone: "muted" }, { t: cleanWhy(d.closedWhy, "no session"), tone: "muted", kind: "sub" }], muted: true };
    if (d.status === "done") return { label, tag, lines: d.bar ? [{ t: `Closed ${px(d.bar.close)}`, label: "Close", value: px(d.bar.close), kind: "main" }, { t: `Range ${span(d.bar.low, d.bar.high)}`, label: "Range", value: span(d.bar.low, d.bar.high), kind: "main" }, { t: reachedLine(d, true), tone: "muted", kind: "sub" }, ev] : [{ t: "Session bar not posted yet", kind: "sub" }, ev], muted: true };
    return { label, tag, lines: stepLines(d.read, d.pricedWhy ? shortWhy(d.pricedWhy, 6) : null, ev.t), muted: !d.read || !!d.read.why };
  });
  const ahead = b.days.filter((d) => d.status === "ahead");
  const note = latestPivotsNote(ahead.map((d) => ({ name: DAY_SHORT[weekdayOf(d.iso)], latestAsOf: d.read?.latestAsOf })), "session");
  const closes = (b.chart?.candles ?? []).map((k) => ({ date: k.iso, close: k.c }));
  return {
    format, file: `batcave-spx-week-${b.mondayIso}${format === "full" ? "-full" : ""}`, width: F.width, height: F.height, scale: F.scale, minTextPx: minTextPxOf(format),
    ticker: "SPX", price: b.spot != null ? px(b.spot) : null, change: dayChange(b.spot, closes, b.nowMs),
    horizon: `Week of ${range}`, asOf: `As of ${b.readAtMs != null ? etFullLabel(b.readAtMs).replace(" Eastern,", " ET,") : "a time not stated"}`,
    chips: stateChips(b.state), sample: b.sample,
    chart: dead ? null : weekShareChart(b), chartNotRead: dead ? `Chart not read: ${shortWhy(b.notReadWhy)}` : b.spot == null ? "Chart not read: no price read" : null,
    rail,
    strip: { title: STRIP_TITLE_DAYS, cards: dead ? [] : cards, notRead: dead, note: dead ? null : note },
    ladders: dead || b.modelWhy ? [] : [ladderLine("Ladder up", p.ladders.up.map((r) => r.price)), ladderLine("Ladder down", p.ladders.down.map((r) => r.price))],
    mark: SHARE_MARK, notice: SHARE_NOTICE,
  };
}

/** Every string the share card can draw (the scan and the banned-word test read this). */
export const imageTexts = (s: ShareCardSpec) => shareCardTexts(s);

/** A round step for a price axis: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(raw: number): number {
  if (!fin(raw) || raw <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * pow;
}

/** Every string the board can show, copy or draw. */
export function weekBoardStrings(b: WeekBoard): string[] {
  const f = weekFaces(b), d = weekDetails(b), ai = weekAi(b);
  return [
    ...[f.vix, f.trend, f.levels, f.range, f.expiries, f.dayodds, ...f.days.cards].flatMap(faceStrings), f.days.title, f.days.sub,
    ...Object.values(d).flat(), ...Object.values(ai).flatMap((a) => [a.title, a.read, ...a.states, ...a.figures.map((x) => `${x.label} ${x.value} ${x.tag ?? ""}`)]),
    ...imageTexts(weekImageSpec(b)),
  ];
}

/** The first banned word in any string of the board, or null. */
export function weekBannedWord(b: WeekBoard): { word: string; text: string } | null {
  for (const s of weekBoardStrings(b)) { const m = BANNED_WORDS_RE.exec(s); if (m) return { word: m[1], text: s }; }
  return null;
}
