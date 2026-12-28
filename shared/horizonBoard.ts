// shared/horizonBoard.ts
//
// The Models tab's horizon boards (owner, Sunday, December 13, 2026, 11:58 PM ET: "the models tab should include
// everything we need for end user like the screenshot i gave you also where is the more defined chart/fractal for 0dte
// week month and 3 month"): the 0DTE, Month and 3 Months views get what the Week view got in shared/weekBoard.ts, side
// cards and bottom cards around the model and one share image each. Pure: the server gathers the inputs
// (server/horizonBoard.ts) from what the desk already computes and this lays them out. It invents no number:
//   - levels and odds: the view's Game plan (shared/gamePlan.ts: hold line, ceiling, floor, nearest ladder levels) and,
//     on Month and 3 Months, the month's floor pivots (shared/floorPivots.ts), each with the option-priced chance of
//     the view's close beyond it off the one CDF grid /api/models publishes for the view; no grid, no odds
//   - range: the central 50%, 75% and 90% of that grid, the view's priced move and (0DTE) today's expiry's own move
//   - expiries: Heatseeker's call wall, put wall and dealer gamma sign per expiry and Outlook's max pain (two tools,
//     labelled): today's expiry; each week's last expiry to the month's end; each monthly expiry to the 3-month end
//   - trend: the price against the floor pivots and the 60, 15 and 5-minute moving-average stacks (server/mtfStack.ts)
//   - events: the calendar (server/econWeek.ts for the week's releases and the tracked companies' earnings;
//     server/volCalendar.ts for FOMC, CPI, jobs, monthly expiries and VIX expiries), with Eastern times where known
//   - strip: VIX daily closes and VIX1D (0DTE); VIX closes (Month); the years zoom's sideways stretches and legs (3M)
//   - periods: 0DTE, Heatseeker's 0DTE path to the close (a dealer overlay, heuristic and untested, said so on its
//     face); Month, week by week; 3 Months, month by month, each step from its own expiry's priced move
// What the reference sheet shows that the desk does not compute is listed in HORIZON_GAPS and said in the Details.
// Every word on a face, in Details, in Copy for AI and on the image comes from here (tests/quant/horizon-board.test.ts).

import { BANNED_WORDS_RE } from "./gamePlanRules";
import { centralBand, dealerFace, rowSide, EXPIRY_NAMES, EXPIRY_WORDS, planSetGroups, planWallNames, holdPlace, holdSide, px, type CdfPoint, type GamePlan, type GamePlanState } from "./gamePlan";
import { MIDDLE_HALF_Z, horizonHead, type SegKey, type Route } from "./modelFractal";
import { eventLine, eventShort, isPivotName, unifyClusters, latestPivotsNote, periodPivotLevels, readChartLevels, periodRead, readLines, stepLines, type PeriodRead, type ReadLevel } from "./periodRead";
import { periodPivots, type PivotDayBar } from "./floorPivots";
import { addDays, etDate, holidayName, isTradingDay, nextTradingDay, sessionCloseMs, sessionOpenMs } from "./exchangeCalendar";
import { FED_TENTATIVE } from "./releaseDates";
import { fullDate } from "./fullDate";
import { monthlyTargetAt } from "./monthlyRoll";
import { etFullLabel, etTimeLabel } from "./etTime";
import { boxLabel, legLabel, longDate, type PriceRegimes } from "./priceRegimes";
import {
  WEEK_FACE_WORDS, WEEK_RANGE_COVERAGES, cleanWhy, eventName, eventTime, faceStrings, faceWords, gridChecked, houseLevelName, houseWords, levelOdds, planReadLevels, planRoutesOf,
  readWhenYear, shortWhy, type Cell, type EventIn, type ExpiryIn, type Face, type Part, type StackIn, type Tone,
} from "./weekBoard";
import {
  SHARE_FORMATS, SHARE_MARK, SHARE_NOTICE, minTextPxOf, buildShareChart, dailyCandles, dayChange, earlyCloseTag, ladderLine, quarterHourCandles, shareCardTexts, weeklyCandles,
  type RailBlock, type ShareCardSpec, type ShareFormat, type ShareLevel, type StripCard,
} from "./shareChart";

export const HORIZON_BOARD_VERSION = "1 (2026-12-14)";

export type BoardHorizon = "daily" | "monthly" | "quarterly";
export const BOARD_HORIZONS: readonly BoardHorizon[] = ["daily", "monthly", "quarterly"];
export type HKey = "today" | "month" | "quarter";
export const HKEY: Record<BoardHorizon, HKey> = { daily: "today", monthly: "month", quarterly: "quarter" };
export const BOARD_KINDS = ["trend", "levels", "range", "expiries", "events", "strip", "periods"] as const;
export type BoardKind = (typeof BOARD_KINDS)[number];
/** The cards of the right-hand column beside the model from 1024 px; the strip sits under the chart, the periods beneath. */
export const SIDE_KINDS: readonly BoardKind[] = ["trend", "levels", "range", "expiries", "events"];
export const cardId = (h: BoardHorizon, k: BoardKind) => `models-${HKEY[h]}-${k}`;
export const HORIZON_CARDS: Record<BoardHorizon, string[]> = {
  daily: BOARD_KINDS.map((k) => cardId("daily", k)), monthly: BOARD_KINDS.map((k) => cardId("monthly", k)), quarterly: BOARD_KINDS.map((k) => cardId("quarterly", k)),
};
/** Every horizon card, in the order the tab places them (after the week board's). */
export const ALL_HORIZON_CARDS: readonly string[] = BOARD_HORIZONS.flatMap((h) => HORIZON_CARDS[h]);
/** The horizon and kind of a card id. */
export function cardOf(id: string): { horizon: BoardHorizon; kind: BoardKind } | null {
  const m = /^models-(today|month|quarter)-([a-z]+)$/.exec(id);
  if (!m || !(BOARD_KINDS as readonly string[]).includes(m[2])) return null;
  const horizon = BOARD_HORIZONS.find((h) => HKEY[h] === m[1]) as BoardHorizon;
  return { horizon, kind: m[2] as BoardKind };
}

/** The view's word on buttons and in titles. */
export const VIEW_WORD: Record<BoardHorizon, string> = { daily: "0DTE", monthly: "Month", quarterly: "3 Months" };

/** Each card's face title (also its Copy for AI title, with the board's name). */
export const CARD_TITLE: Record<BoardHorizon, Record<BoardKind, string>> = {
  daily: { trend: "Intraday trend", levels: "Today's levels and odds", range: "Today's priced range", expiries: "Today's expiry", events: "Today's events", strip: "VIX and VIX1D", periods: "Path to the close" },
  monthly: { trend: "Trend by timeframe", levels: "Month levels and odds", range: "Month range", expiries: "Expiries this month", events: "The month's events", strip: "VIX", periods: "Week by week" },
  quarterly: { trend: "Trend by timeframe", levels: "3-month levels and odds", range: "3-month range", expiries: "Monthly expiries", events: "Major events", strip: "Years context", periods: "Month by month" },
};
/** The registry's titles (at most 24 characters each, shared/workspacePanels.ts). */
export const REGISTRY_TITLE: Record<BoardHorizon, Record<BoardKind, string>> = {
  daily: { trend: "0DTE intraday trend", levels: "0DTE levels and odds", range: "0DTE priced range", expiries: "0DTE expiry levels", events: "0DTE events", strip: "0DTE VIX and VIX1D", periods: "0DTE path to the close" },
  monthly: { trend: "Month trend", levels: "Month levels and odds", range: "Month range", expiries: "Month expiries", events: "Month events", strip: "Month VIX strip", periods: "Month week by week" },
  quarterly: { trend: "3-month trend", levels: "3-month levels and odds", range: "3-month range", expiries: "3-month expiries", events: "3-month events", strip: "Years context strip", periods: "3-month month by month" },
};

/** What the reference sheet shows that the desk does not compute, per view. Named, never filled in. */
export const HORIZON_GAPS: Record<BoardHorizon, ReadonlyArray<{ part: string; why: string }>> = {
  daily: [
    { part: "Odds that a level is touched today", why: "the grid prices today's close only; a touch needs the path, which is not priced" },
    { part: "Hold and fail levels for each hour", why: "the hold line is graded for the 0DTE morning map only; no tested rule names one per hour" },
    { part: "A forward band for the VIX or VIX1D", why: "the desk has no model of where either goes next; only their reads are shown" },
  ],
  monthly: [
    { part: "Week-of-month odds", why: "no counted table of which week of the month held its high or low exists; only the weekday table for the week is counted" },
    { part: "Earnings beyond the tracked large companies", why: "the earnings feed lists the large companies the desk tracks, not every index weight" },
    { part: "Odds that a level is touched during the month", why: "the grid prices the month's close only" },
  ],
  quarterly: [
    { part: "Earnings in the window", why: "the earnings feed is read a week at a time, and thirteen weekly reads on every refresh is not built" },
    { part: "Quarter pivots", why: "floor pivots are built for the day, the week and the month only; the 3-month view uses the month's" },
    { part: "Odds that a level is touched in the window", why: "the grid prices the window's close only" },
  ],
};

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WD_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dowOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const md = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
const longDay = (iso: string) => `${WD_LONG[dowOf(iso)]}, ${MONTH_LONG[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
/** "Fri Dec 18, 2026". */
export const tagDay = (iso: string) => `${DOW[dowOf(iso)]} ${fullDate(iso)}`;
const wdShort = (iso: string) => `${DOW[dowOf(iso)]} ${md(iso)}`;
const pc = (x: number) => (x < 0.005 ? "<1%" : x > 0.995 ? ">99%" : `${Math.round(x * 100)}%`);
const span = (lo: number, hi: number) => `${px(lo)}–${px(hi)}`;
const dash = "–";

/**
 * A horizon's name with its real end date, as the chart's tags and the image say it: "Today", "Next session Mon Dec 14,
 * 2026", "Week to Fri Dec 18, 2026", "Month to Fri Jan 15, 2027", "3 months to Fri Mar 19, 2027".
 */
export function horizonTag(seg: SegKey, endIso: string, todayIso: string): string {
  return horizonHead(seg, endIso, todayIso);
}

/** The board's title: "SPX 0DTE, Monday, December 14, 2026", "SPX month to Friday, January 15, 2027". */
export function boardTitle(h: BoardHorizon, endIso: string): string {
  return h === "daily" ? `SPX 0DTE, ${longDay(endIso)}` : `SPX ${h === "monthly" ? "month" : "3 months"} to ${longDay(endIso)}`;
}

// ── Inputs ──────────────────────────────────────────────────────────────────

export interface PathPoint { atMs: number; median: number; up1: number; dn1: number }
export interface BoardExpiryIn extends ExpiryIn { /** "monthly" for a third-Friday expiry, "quarterly" for March, June, September or December's. */ tag: "daily" | "weekly" | "monthly" | "quarterly" }
export interface OpeningIn { state: string; inCharge: boolean; readAtMs: number | null; lockedAtMs: number | null; reason: string | null }

export interface HorizonBoardInputs {
  horizon: BoardHorizon;
  nowMs: number;
  sample: boolean;
  /** The view's Game plan (server/gamePlan.ts). */
  plan: GamePlan;
  /** The view's CDF grid, only when its odds are option-priced. */
  cdf: { expiry: string | null; points: CdfPoint[] } | null;
  oddsWhy: string | null;
  vixTerm: number | null;
  daily: Part<PivotDayBar[]>;
  /** 0DTE: Schwab's intraday $SPX bars of the last two sessions (the 15-minute candles). */
  intraday: Part<Array<{ t: number; o: number; h: number; l: number; c: number }>>;
  /** Each expiry's priced move: one standard deviation of the close on that date (server/modelFractal.ts). */
  terms: Part<Array<{ expiry: string; oneSigma: number }>>;
  expiries: BoardExpiryIn[];
  maxPainAtMs: number | null;
  stacks: Part<{ h1: StackIn | null; m15: StackIn | null; m5: StackIn | null }>;
  events: Part<Array<{ iso: string; events: EventIn[] }>>;
  /** Where the calendar's events come from, in words. */
  eventsFrom: string;
  vix: Part<Array<{ date: string; close: number }>>;
  vix1d: { value: number | null; asOfMs: number | null; reason: string | null };
  /** 0DTE: the opening re-read's state (server/openingRead.ts). */
  opening: OpeningIn | null;
  /** 0DTE: Heatseeker's path to the close (server/odteForward.ts), and what it is. */
  path: Part<PathPoint[]> & { basis: string | null };
  /** 3 Months: the years zoom's regimes (shared/priceRegimes.ts over Schwab's daily closes). */
  years: Part<PriceRegimes | null>;
  /** Each shorter horizon's option-priced range at its own date (shared/modelFractal.ts optionEnvelopes). */
  nested: Array<{ seg: SegKey; endIso: string; lo: number; hi: number }>;
}

// ── The board ───────────────────────────────────────────────────────────────

export interface TrendRow { tf: string; state: "above" | "below" | "at" | "up" | "down" | "mixed" | "not_read"; line: number | null; lineName: string; why: string | null }
export interface LevelRow { name: string; price: number; kind: "ceiling" | "hold" | "floor" | "ladder" | "pivot"; side: "above" | "below"; odds: number | null }
export interface ExpiryRow { iso: string; tag: BoardExpiryIn["tag"]; status: "ahead" | "expired"; callWall: number | null; putWall: number | null; maxPain: number | null; sign: 1 | -1 | null; wallsWhy: string | null; maxPainWhy: string | null; readAtMs: number | null; /** Set when the side is the Signals map's, with that map's read time; readAtMs is Heatseeker's. */ signMap?: { atMs: number | null } }
export interface EventRow { iso: string; time: string; title: string; estimated: boolean }
export interface PeriodCard {
  /** 0DTE: the path's instant; Month and 3 Months: the step's last session. */
  iso: string; atMs: number | null; label: string;
  priced: { lo: number; hi: number; midLo: number; midHi: number; sigma: number } | null; pricedWhy: string | null;
  path: PathPoint | null;
  callWall: number | null; putWall: number | null; maxPain: number | null;
  events: EventRow[];
  /** Upside, chop zone and downside inside the step's priced range (shared/periodRead.ts). */
  read: PeriodRead | null;
}

export interface HorizonBoard {
  version: string;
  horizon: BoardHorizon;
  nowMs: number;
  readAtMs: number | null;
  sample: boolean;
  state: GamePlanState;
  notReadWhy: string | null;
  startIso: string;
  endIso: string;
  title: string;
  /** "Week to Fri Dec 18, 2026" style name of the horizon drawn. */
  current: string;
  spot: number | null;
  plan: GamePlan;
  trend: { rows: TrendRow[] };
  levels: { rows: LevelRow[]; expiry: string | null; gridPoints: number; oddsWhy: string | null; holdSide: "above" | "below" | null; holdPlace: "below floor" | "above ceiling" | null; from: string | null; opening: OpeningIn | null };
  range: { bands: Array<{ coverage: number; lo: number; hi: number }>; expiry: string | null; why: string | null; pricedMove: { lo: number; hi: number; optionPriced: boolean } | null; byClose: PeriodCard["priced"]; byCloseWhy: string | null };
  expiries: { rows: ExpiryRow[]; maxPainAtMs: number | null };
  events: { rows: EventRow[]; why: string | null; from: string };
  strip: {
    vix: { closes: Array<{ date: string; close: number }>; last: number | null; change: number | null; lo: number | null; hi: number | null; term: number | null; why: string | null };
    vix1d: { value: number | null; asOfMs: number | null; why: string | null } | null;
    years: { regimes: PriceRegimes | null; why: string | null } | null;
  };
  periods: { cards: PeriodCard[]; why: string | null; basis: string | null };
  routes: Route[];
  chart: ReturnType<typeof buildShareChart> | null;
  /** Schwab's daily closes, oldest first (the headline's day change). */
  closes: Array<{ date: string; close: number }>;
  gaps: ReadonlyArray<{ part: string; why: string }>;
  /** Month only: the line that says the view rolled to the next monthly expiry (shared/monthlyRoll.ts), else null. */
  roll: string | null;
}

const STACK_STATE: Record<StackIn["alignment"], TrendRow["state"]> = { bull: "up", bear: "down", mixed: "mixed", insufficient: "not_read" };

/** The up, base and down routes through the plan's levels (shared/weekBoard.ts planRoutesOf). */
export const planRoutes = planRoutesOf;

/** The board from its inputs. Pure. */
export function buildHorizonBoard(given: HorizonBoardInputs): HorizonBoard {
  const i = gridChecked(given);
  const h = i.horizon, p = i.plan;
  const spot = fin(p.spot) ? p.spot : null;
  const startIso = p.window.startIso, endIso = p.window.endIso;
  const todayIso = etDate(i.nowMs);
  const closedAt = (iso: string) => (sessionCloseMs(iso) ?? Number.POSITIVE_INFINITY) <= i.nowMs;
  const bars = i.daily.state === "ok" ? i.daily.value.filter((b) => [b.open, b.high, b.low, b.close].every(fin)).slice().sort((a, b) => (a.date < b.date ? -1 : 1)) : [];
  const session = startIso;

  // Trend.
  const same = 1;
  const pivotRow = (tf: string, per: "day" | "week" | "month"): TrendRow => {
    const pv = bars.length ? periodPivots(per, bars, session) : { pivots: null, reason: i.daily.reason ?? "the daily bars were not read" };
    if (!pv.pivots || spot == null) return { tf, state: "not_read", line: null, lineName: "pivot", why: spot == null ? "no price read" : cleanWhy(pv.reason, "no pivot") };
    const d = spot - pv.pivots.p;
    return { tf, state: Math.abs(d) <= same ? "at" : d > 0 ? "above" : "below", line: pv.pivots.p, lineName: "pivot", why: null };
  };
  const stackRow = (tf: string, s: StackIn | null | undefined): TrendRow => {
    if (i.stacks.state !== "ok" || !s) return { tf, state: "not_read", line: null, lineName: "13-bar average", why: cleanWhy(i.stacks.reason, "the intraday bars were not read") };
    const st = STACK_STATE[s.alignment];
    return { tf, state: st, line: fin(s.line) ? s.line : null, lineName: "13-bar average", why: st === "not_read" ? "too few bars for the averages" : null };
  };
  const trend = {
    rows: h === "daily"
      ? [stackRow("60 min", i.stacks.value?.h1), stackRow("15 min", i.stacks.value?.m15), stackRow("5 min", i.stacks.value?.m5), pivotRow("Day", "day")]
      : h === "monthly"
        ? [pivotRow("Month", "month"), pivotRow("Week", "week"), pivotRow("Day", "day"), stackRow("60 min", i.stacks.value?.h1)]
        : [pivotRow("Month", "month"), pivotRow("Week", "week"), pivotRow("Day", "day")],
  };

  // Levels with the option-priced chance of the view's close beyond each.
  const pts = i.cdf?.points?.length ? i.cdf.points : null;
  const rows: LevelRow[] = [];
  const add = (name: string, price: number | null | undefined, kind: LevelRow["kind"]) => {
    // The hold line, ceiling and floor are each listed even at one price (third review of #382: the 0DTE floor at the
    // hold line's price was missing from the rail); a ladder or pivot level at a listed price is not.
    if (!fin(price) || spot == null || (kind !== "ceiling" && kind !== "hold" && kind !== "floor" && rows.some((r) => Math.abs(r.price - price) < 0.5))) return;
    rows.push({ name, price, kind, ...levelOdds(pts, price, spot) });
  };
  add(planWallNames(p).up, p.ceiling?.price, "ceiling");
  add("Hold line", p.hold?.price, "hold");
  add(planWallNames(p).down, p.floor?.price, "floor");
  if (h === "daily") {
    const up = p.ladders.up.find((r) => !rows.some((x) => Math.abs(x.price - r.price) < 0.5));
    const dn = p.ladders.down.find((r) => !rows.some((x) => Math.abs(x.price - r.price) < 0.5));
    if (up) add(houseLevelName(up.name), up.price, "ladder");
    if (dn) add(houseLevelName(dn.name), dn.price, "ladder");
  } else {
    const mp = bars.length ? periodPivots("month", bars, session).pivots : null;
    if (mp) { add("Month R1", mp.r1, "pivot"); add("Month S1", mp.s1, "pivot"); if (h === "quarterly") { add("Month R2", mp.r2, "pivot"); add("Month S2", mp.s2, "pivot"); } }
  }
  rows.sort((a, b) => b.price - a.price);
  const oddsWhy = pts ? null : cleanWhy(i.oddsWhy ?? p.bandsWhy, "the view's odds are not option-priced right now");
  const levels = { rows, expiry: i.cdf?.expiry ?? null, gridPoints: pts?.length ?? 0, oddsWhy, holdSide: holdSide(p), holdPlace: holdPlace(p), from: p.levelsFrom, opening: i.opening };

  // Range.
  const bands = pts ? WEEK_RANGE_COVERAGES.map((c) => centralBand(pts, c)).filter((b): b is { lo: number; hi: number; coverage: number } => !!b) : [];
  const moveOf = (iso: string) => {
    const t = i.terms.state === "ok" ? i.terms.value.find((x) => x.expiry === iso && fin(x.oneSigma) && x.oneSigma > 0) : null;
    if (!t || spot == null) return null;
    const s = t.oneSigma;
    return { lo: spot - s, hi: spot + s, midLo: spot - MIDDLE_HALF_Z * s, midHi: spot + MIDDLE_HALF_Z * s, sigma: s };
  };
  const termWhy = i.terms.state !== "ok" ? cleanWhy(i.terms.reason, "the option chain's priced moves were not read") : "no expiry of its own was priced for this date";
  const byClose = h === "daily" ? moveOf(endIso) : null;
  const range = {
    bands, expiry: i.cdf?.expiry ?? null, why: bands.length ? null : pts ? "the option-implied grid does not reach these ranges" : oddsWhy,
    pricedMove: p.pricedMove ? { lo: p.pricedMove.lo, hi: p.pricedMove.hi, optionPriced: p.pricedMove.optionPriced } : null,
    byClose, byCloseWhy: h === "daily" && !byClose ? termWhy : null,
  };

  // Expiries.
  const exRows: ExpiryRow[] = i.expiries.slice().sort((a, b) => (a.iso < b.iso ? -1 : 1)).map((e) => {
    if (closedAt(e.iso)) return { iso: e.iso, tag: e.tag, status: "expired", callWall: null, putWall: null, maxPain: null, sign: null, wallsWhy: "this expiry has settled", maxPainWhy: "this expiry has settled", readAtMs: null };
    const ok = e.heat.state === "ok";
    return { iso: e.iso, tag: e.tag, status: "ahead", callWall: ok ? e.heat.callWall : null, putWall: ok ? e.heat.putWall : null, ...rowSide(p, e.iso, ok ? e.heat.sign : null), maxPain: fin(e.maxPain.value) ? e.maxPain.value : null, wallsWhy: ok ? null : cleanWhy(e.heat.reason, "Heatseeker's map was not read"), maxPainWhy: fin(e.maxPain.value) ? null : cleanWhy(e.maxPain.reason, "not read"), readAtMs: e.heat.readAtMs };
  });

  // Events.
  const evRows: EventRow[] = i.events.state === "ok" ? i.events.value.flatMap((d) => d.events.map((e) => ({ iso: d.iso, time: eventTime(e.time), title: houseWords(eventName(e.title)), estimated: e.estimated }))).filter((e) => e.title && e.iso >= startIso && e.iso <= endIso)
    .sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : timeKey(a.time) - timeKey(b.time))) : [];
  const events = { rows: evRows, why: i.events.state === "ok" ? null : cleanWhy(i.events.reason, "the calendar was not read"), from: i.eventsFrom };

  // Strip.
  const vc = i.vix.state === "ok" ? i.vix.value.filter((x) => fin(x.close) && x.close > 0).slice().sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-30) : [];
  const vix = vc.length >= 2
    ? { closes: vc, last: vc[vc.length - 1].close, change: vc[vc.length - 1].close - vc[vc.length - 2].close, lo: Math.min(...vc.map((x) => x.close)), hi: Math.max(...vc.map((x) => x.close)), term: fin(i.vixTerm) ? i.vixTerm : null, why: null }
    : { closes: [], last: null, change: null, lo: null, hi: null, term: fin(i.vixTerm) ? i.vixTerm : null, why: cleanWhy(i.vix.reason, "Schwab returned too few daily VIX closes") };
  const strip: HorizonBoard["strip"] = {
    vix,
    vix1d: h === "daily" ? { value: fin(i.vix1d.value) ? i.vix1d.value : null, asOfMs: i.vix1d.asOfMs, why: fin(i.vix1d.value) ? null : cleanWhy(i.vix1d.reason, "Schwab did not answer for $VIX1D") } : null,
    years: h === "quarterly" ? { regimes: i.years.state === "ok" ? i.years.value : null, why: i.years.state === "ok" && i.years.value?.first ? null : cleanWhy(i.years.reason, "the daily history was not read") } : null,
  };

  // Periods.
  const exOf = (iso: string) => exRows.find((r) => r.iso === iso);
  let periods: HorizonBoard["periods"];
  if (h === "daily") {
    const pathPts = i.path.state === "ok" ? i.path.value.filter((x) => [x.atMs, x.median, x.up1, x.dn1].every(fin)).sort((a, b) => a.atMs - b.atMs) : [];
    // The path at each hour to the close (the point nearest each top of the hour) and at the close itself, one card each.
    const close = sessionCloseMs(endIso) ?? 0;
    const marks: PathPoint[] = [];
    if (pathPts.length) {
      const first = pathPts[0].atMs, last = pathPts[pathPts.length - 1].atMs;
      for (let t = Math.ceil(first / 3_600_000) * 3_600_000; t < last - 20 * 60_000; t += 3_600_000) {
        const near = pathPts.reduce((a, x) => (Math.abs(x.atMs - t) < Math.abs(a.atMs - t) ? x : a));
        if (Math.abs(near.atMs - t) <= 15 * 60_000 && !marks.includes(near)) marks.push(near);
      }
      marks.push(pathPts[pathPts.length - 1]);
    }
    void close;
    const take = marks.length > 7 ? marks.filter((_, k) => k % Math.ceil(marks.length / 7) === 0 || k === marks.length - 1) : marks;
    // Today's levels for every hour: the session's own pivots, the plan's levels and today's expiry's walls and max pain.
    const piv = periodPivotLevels("day", bars, endIso);
    const ex0 = exRows.find((r) => r.iso === endIso);
    const lv: ReadLevel[] = [...planReadLevels(p),
      { name: EXPIRY_NAMES.above, price: ex0?.callWall }, { name: EXPIRY_NAMES.below, price: ex0?.putWall }, { name: EXPIRY_NAMES.pain, price: ex0?.maxPain }, ...piv.levels].filter((l): l is ReadLevel => fin(l.price));
    // Each hour's card lists the session's events from the hour before it (the first card, everything before it; an
    // event with no time, on the last card).
    const openMs = sessionOpenMs(endIso) ?? 0;
    const minOf = (ms: number) => 570 + Math.round((ms - openMs) / 60_000);
    const today = evRows.filter((e) => e.iso === endIso);
    const evAt = (k: number) => today.filter((e) => { const t = timeKey(e.time); const hi = k === take.length - 1 ? Infinity : minOf(take[k].atMs); const lo = k ? minOf(take[k - 1].atMs) : -Infinity; return t > lo && t <= hi; });
    periods = { cards: take.map((x, k) => ({ iso: endIso, atMs: x.atMs, label: etTimeLabel(x.atMs), priced: null, pricedWhy: null, path: x, callWall: null, putWall: null, maxPain: null, events: evAt(k),
      // The path's band at that hour is the range; the grid's chance only on the close, the expiry it prices.
      read: periodRead({ spot, levels: lv, range: { lo: x.dn1, hi: x.up1 }, cdf: k === take.length - 1 ? i.cdf : null, expiryIso: endIso, levelsFrom: piv.from, latestAsOf: piv.latestAsOf }) })), why: pathPts.length ? null : cleanWhy(i.path.reason, "Heatseeker's 0DTE path was not read"), basis: i.path.basis ? cleanWhy(i.path.basis) : null };
  } else {
    // Month: each week's last expiry; 3 Months: each monthly expiry.
    const steps = exRows.filter((r) => r.status === "ahead").map((r) => r.iso);
    periods = {
      cards: steps.map((iso, k) => {
        const from = k ? addDays(steps[k - 1], 1) : startIso;
        const m = moveOf(iso);
        const ex = exOf(iso);
        // The step's own pivots (the week's on Month, the month's on 3 Months), the plan's levels and its expiry's walls.
        const piv = periodPivotLevels(h === "monthly" ? "week" : "month", bars, from);
        const lv: ReadLevel[] = [...planReadLevels(p),
          { name: EXPIRY_NAMES.above, price: ex?.callWall }, { name: EXPIRY_NAMES.below, price: ex?.putWall }, { name: EXPIRY_NAMES.pain, price: ex?.maxPain }, ...piv.levels].filter((l): l is ReadLevel => fin(l.price));
        const read = periodRead({ spot, levels: lv, range: m, rangeWhy: m ? null : termWhy, cdf: i.cdf, expiryIso: iso, levelsFrom: piv.from, latestAsOf: piv.latestAsOf });
        return { iso, atMs: null, label: h === "monthly" ? `Week to ${tagDay(iso)}` : `To ${tagDay(iso)}`, priced: m, pricedWhy: m ? null : termWhy, path: null, callWall: ex?.callWall ?? null, putWall: ex?.putWall ?? null, maxPain: ex?.maxPain ?? null, events: evRows.filter((e) => e.iso >= from && e.iso <= iso), read };
      }),
      why: steps.length ? null : "no expiry left in the window", basis: null,
    };
  }

  unifyClusters(periods.cards.map((c) => c.read));

  // Routes and the image's chart.
  const routes = spot != null ? planRoutes(p) : [];
  let chart: HorizonBoard["chart"] = null;
  const current = horizonTag(h === "daily" ? "day" : h === "monthly" ? "month" : "quarter", endIso, todayIso);
  if (spot != null) {
    const candles = h === "daily" ? quarterHourCandles(i.intraday.state === "ok" ? i.intraday.value : []) : h === "monthly" ? dailyCandles(bars, 42, i.nowMs) : weeklyCandles(bars, 26);
    // The view's own expiry: the one its window ends on (0DTE today's, Month the monthly, 3 Months the quarterly).
    const main = exRows.find((r) => r.status === "ahead" && r.iso === endIso) ?? exRows.filter((r) => r.status === "ahead").slice(-1)[0];
    const lv: ShareLevel[] = [];
    const put = (name: string, price: number | null | undefined, tone: ShareLevel["tone"], style: ShareLevel["style"], card = false) => {
    if (!fin(price)) return;
    const same = lv.find((l) => Math.abs(l.price - price) < 0.5 && l.name === name);
    if (same) { if (card) same.card = true; return; }
    lv.push({ name, price, tone, style, ...(card ? { card } : {}) });
  };
    put(planWallNames(p).up, p.ceiling?.price, "plain", "solid"); put("Hold line", p.hold?.price, "hold", "solid"); put(planWallNames(p).down, p.floor?.price, "plain", "solid");
    if (main) { put(`${EXPIRY_NAMES.above} ${fullDate(main.iso)}`, main.callWall, "call", "dashed"); put(`${EXPIRY_NAMES.below} ${fullDate(main.iso)}`, main.putWall, "put", "dashed"); put(`${EXPIRY_NAMES.pain} ${fullDate(main.iso)}`, main.maxPain, "pain", "dashed"); }
    const pivotPer = h === "daily" ? "day" : "month";
    const pv = bars.length ? periodPivots(pivotPer, bars, session).pivots : null;
    if (pv) { const w = h === "daily" ? "Day" : "Month"; put(`${w} pivot`, pv.p, "pivot", "dotted"); put(`${w} R1`, pv.r1, "pivot", "dotted"); put(`${w} S1`, pv.s1, "pivot", "dotted"); }
    // Each level the step cards name (review of #382: a card's chop edges and ladder levels were not on the chart).
    for (const l of readChartLevels(periods.cards.map((c) => ({ read: c.read, expiryIso: c.iso })), h === "daily" ? "Day" : h === "monthly" ? "Week" : "Month", main?.iso ?? null)) put(l.name, l.price, isPivotName(l.name) ? "pivot" : "plain", isPivotName(l.name) ? "dotted" : "solid", true);
    const boxes = h === "daily" ? (byClose ? [{ iso: endIso, ...byClose }] : []) : periods.cards.filter((c) => c.priced).map((c) => ({ iso: c.iso, ...(c.priced as NonNullable<PeriodCard["priced"]>) }));
    const segs: SegKey[] = h === "daily" ? [] : h === "monthly" ? ["day", "week"] : ["day", "week", "month"];
    const nested = i.nested.filter((n) => segs.includes(n.seg) && n.endIso < endIso).map((n) => ({ label: horizonTag(n.seg, n.endIso, todayIso), iso: n.endIso, lo: n.lo, hi: n.hi }));
    const open = sessionOpenMs(startIso);
    chart = buildShareChart({
      nowMs: i.nowMs, spot, candles, candleKind: h === "daily" ? "15-minute" : h === "monthly" ? "daily" : "weekly",
      projStartMs: Math.max(i.nowMs, h === "daily" && open != null ? open : i.nowMs), endIso, bands, bandsExpiry: range.expiry, bandsWhy: range.why,
      boxes, nested, routes, levels: lv, current, wallsIso: main?.iso ?? null,
    });
  }

  return {
    version: HORIZON_BOARD_VERSION, horizon: h, nowMs: i.nowMs, readAtMs: p.readAtMs, sample: i.sample, state: p.state,
    notReadWhy: p.state === "not_read" ? cleanWhy(p.notReadWhy, "the view was not built") : null,
    startIso, endIso, title: boardTitle(h, endIso), current, spot, plan: p, trend, levels, range,
    expiries: { rows: exRows, maxPainAtMs: i.maxPainAtMs }, events, strip, periods, routes, chart, closes: bars.slice(-5).map((x) => ({ date: x.date, close: x.close })), gaps: HORIZON_GAPS[h],
    roll: h === "monthly" ? rollLine(i.nowMs, endIso) : null,
  };
}

/** "Rolled to the Jan 15, 2027 expiry: this month's, Dec 18, 2026, is less than a week away" when the Month view rolled. */
export function rollLine(nowMs: number, endIso: string): string | null {
  const t = monthlyTargetAt(nowMs);
  return t.rolledFrom && tradingOnOrBeforeIso(t.iso) === endIso ? `Rolled to the ${fullDate(t.iso)} expiry: this month's, ${fullDate(t.rolledFrom)}, is less than a week away` : null;
}
const tradingOnOrBeforeIso = (iso: string) => { let d = iso; for (let k = 0; k < 10 && !isTradingDay(d); k++) d = addDays(d, -1); return d; };

/** An event's time for sorting ("8:30 AM ET" before "2:00 PM ET"; no time last). */
function timeKey(t: string): number {
  const m = /^(\d{1,2}):(\d{2}) (AM|PM)/.exec(t);
  return m ? ((+m[1] % 12) + (m[3] === "PM" ? 12 : 0)) * 60 + +m[2] : 24 * 60;
}

// ── The cards' words ────────────────────────────────────────────────────────

const STATE_CHIP: Record<GamePlanState, string | null> = { ok: null, partial: null, last_session: "last session", closed: "closed", stale: "stale", not_read: "not read" };
const face = (id: string, title: string, f: Partial<Face> = {}): Face => ({ id, title, sub: null, chips: [], head: null, rows: [], notes: [], notRead: null, odds: null, ...f });
const chipsOf = (b: HorizonBoard) => [...(STATE_CHIP[b.state] ? [STATE_CHIP[b.state] as string] : []), ...(b.sample ? ["sample data"] : [])];
const TREND_WORD: Record<TrendRow["state"], string> = { above: "above", below: "below", at: "at", up: "up", down: "down", mixed: "mixed", not_read: "not read" };
const trendTone = (s: TrendRow["state"]): Tone | undefined => (s === "above" || s === "up" ? "up" : s === "below" || s === "down" ? "down" : "muted");
const gammaWord = (r: ExpiryRow) => (r.status === "expired" ? "settled" : r.sign === 1 ? "long" : r.sign === -1 ? "short" : dash);

export interface HorizonFaces { trend: Face; levels: Face; range: Face; expiries: Face; events: Face; strip: Face; periods: { title: string; sub: string; cards: Face[]; notRead: string | null; note: string | null } }

/** Every card's face, as the tab draws it and as the share image draws it. At most 40 words each (tested). */
export function horizonFaces(b: HorizonBoard): HorizonFaces {
  const h = b.horizon, T = CARD_TITLE[h];
  const chips = chipsOf(b);
  const id = (k: BoardKind) => cardId(h, k);
  const dead = b.state === "not_read" ? `Not read: ${shortWhy(b.notReadWhy)}` : null;
  const endFull = fullDate(b.endIso);

  const trend = dead ? face(id("trend"), T.trend, { chips, notRead: dead }) : face(id("trend"), T.trend, {
    chips, sub: b.spot != null ? `SPX ${px(b.spot)}, ${readWhenYear(b.readAtMs, b.nowMs)}` : null,
    rows: b.trend.rows.map((r) => [{ t: r.tf }, { t: sentence(TREND_WORD[r.state]), tone: trendTone(r.state) }, { t: r.line != null ? `${r.lineName === "pivot" ? "Pivot" : "Line"} ${px(r.line)}` : dash, tone: "muted" as Tone }]),
  });

  const L = b.levels;
  // Where today's levels come from, then the hold line's place, then its side of the price.
  const openNote = h === "daily" && L.opening ? (L.opening.inCharge ? `Opening re-read${L.opening.lockedAtMs ? `, locked ${etTimeLabel(L.opening.lockedAtMs)}` : ""}` : "Pre-market map; re-read from 9:35 AM ET") : null;
  const levels = dead ? face(id("levels"), T.levels, { chips, notRead: dead }) : face(id("levels"), T.levels, {
    chips,
    sub: L.oddsWhy ? `Odds not read: ${shortWhy(L.oddsWhy, 6)}` : `Chance of the close, option-priced${L.expiry ? `, ${fullDate(L.expiry)}` : ""}`,
    rows: L.rows.slice(0, h === "daily" ? 5 : 6).map((r) => [{ t: r.name }, { t: px(r.price) }, r.odds != null ? { t: `${pc(r.odds)} ${r.side}`, odds: true } : { t: dash, tone: "muted" as Tone }]),
    notes: [...(L.rows.length ? [] : ["No level read"]), ...(openNote ? [openNote] : []), ...(L.holdPlace ? [`Hold line ${L.holdPlace === "below floor" ? `below ${planWallNames(b.plan).down.toLowerCase()}` : `above ${planWallNames(b.plan).up.toLowerCase()}`}`] : L.holdSide ? [`Price ${L.holdSide === "above" ? "below" : "above"} the hold line`] : [])],
    sets: L.rows.length ? planSetGroups(b.plan) : [],
    odds: L.oddsWhy || !L.rows.some((r) => r.odds != null) ? null : { basis: "option-priced", expiry: L.expiry },
  });

  // At most WEEK_FACE_WORDS words with the closed Details row, whatever the levels are called: the last note gives way
  // first (the Details keep every one).
  while (levels.notes.length && faceWords(levels) + 1 > WEEK_FACE_WORDS) levels.notes = levels.notes.slice(0, -1);
  const R = b.range;
  const range = dead ? face(id("range"), T.range, { chips, notRead: dead }) : face(id("range"), T.range, {
    chips,
    sub: R.bands.length ? `Share of closes inside, option-priced${R.expiry ? `, ${fullDate(R.expiry)}` : ""}` : `Ranges not read: ${shortWhy(R.why, 6)}`,
    rows: [
      ...(R.byClose ? [[{ t: "By the close" }, { t: span(R.byClose.lo, R.byClose.hi) }], [{ t: "Middle half" }, { t: span(R.byClose.midLo, R.byClose.midHi) }]] : []),
      ...R.bands.map((x) => [{ t: `${Math.round(x.coverage * 100)}%`, odds: true }, { t: span(x.lo, x.hi) }]),
      ...(R.pricedMove && !R.byClose ? [[{ t: R.pricedMove.optionPriced ? "Priced move" : "VIX estimate" }, { t: span(R.pricedMove.lo, R.pricedMove.hi) }]] : []),
    ] as Cell[][],
    notes: R.byCloseWhy ? ["Today's own move not read"] : [],
    odds: R.bands.length ? { basis: "option-priced", expiry: R.expiry } : null,
  });

  const ex = b.expiries.rows;
  const anyEx = ex.some((r) => r.callWall != null || r.putWall != null || r.maxPain != null);
  let expiries: Face;
  if (dead) expiries = face(id("expiries"), T.expiries, { chips, notRead: dead });
  else if (h === "daily") {
    const r = ex[0];
    expiries = !r || !anyEx ? face(id("expiries"), T.expiries, { chips, sub: r ? tagDay(r.iso) : null, notRead: `Not read: ${shortWhy(r?.wallsWhy ?? "no expiry today")}` }) : face(id("expiries"), T.expiries, {
      chips, sub: tagDay(r.iso),
      rows: [
        [{ t: EXPIRY_NAMES.above }, { t: r.callWall != null ? px(r.callWall) : dash, tone: "call" }],
        [{ t: EXPIRY_NAMES.below }, { t: r.putWall != null ? px(r.putWall) : dash, tone: "put" }],
        [{ t: EXPIRY_NAMES.pain }, { t: r.maxPain != null ? px(r.maxPain) : dash }],
        [{ t: "Dealer gamma" }, { t: gammaWord(r), tone: r.sign === -1 ? "warn" : "muted" }],
      ],
      notes: [dealerFace(r.sign)], set: { set: "expiryMap", takenAtMs: r.readAtMs },
    });
  } else {
    expiries = face(id("expiries"), T.expiries, {
      chips, sub: `To ${endFull}${ex.some((r) => r.tag === "monthly" || r.tag === "quarterly") ? "; M marks a monthly" : ""}`,
      head: anyEx ? ["Expiry", EXPIRY_NAMES.below, EXPIRY_NAMES.above, EXPIRY_NAMES.pain, "Gamma"] : null,
      rows: anyEx ? ex.slice(0, 6).map((r) => [
        { t: `${wdShort(r.iso)}${r.tag === "monthly" || r.tag === "quarterly" ? " M" : ""}`, tone: r.status === "ahead" ? undefined : "muted" as Tone },
        { t: r.putWall != null ? px(r.putWall) : dash, tone: "put" as Tone }, { t: r.callWall != null ? px(r.callWall) : dash, tone: "call" as Tone },
        { t: r.maxPain != null ? px(r.maxPain) : dash }, { t: gammaWord(r), tone: r.sign === -1 ? "warn" as Tone : "muted" as Tone },
      ]) : [],
      set: anyEx ? { set: "expiryMap", takenAtMs: ex.find((r) => r.readAtMs != null)?.readAtMs ?? null } : null,
      notRead: anyEx ? null : `Not read: ${shortWhy(ex.find((r) => r.status === "ahead")?.wallsWhy ?? "no expiry left in the window")}`,
    });
  }

  const E = b.events;
  const evMax = h === "daily" ? 4 : 5;
  const events = face(id("events"), T.events, {
    chips, sub: h === "daily" ? tagDay(b.endIso) : `To ${endFull}`,
    rows: E.rows.slice(0, evMax).map((e) => [{ t: `${h === "daily" ? "" : `${wdShort(e.iso)} `}${e.time ? `${e.time} ` : ""}${eventShort(e.title)}${e.estimated ? " (est.)" : ""}`.trim() }]),
    notes: [...(E.rows.length ? [] : [E.why ? "Events not read" : "No event listed"]), ...(E.rows.length > evMax ? [`+${E.rows.length - evMax} more in Details`] : [])],
  });

  const S = b.strip;
  let strip: Face;
  if (h === "quarterly") {
    const r = S.years?.regimes;
    const leg = r?.legs.length ? r.legs[r.legs.length - 1] : null;
    const box = r?.boxes.length ? r.boxes[r.boxes.length - 1] : null;
    strip = !r || !r.first ? face(id("strip"), T.strip, { notRead: `Not read: ${shortWhy(S.years?.why)}` }) : face(id("strip"), T.strip, {
      sub: `Daily closes, ${fullDate(r.first)} to ${fullDate(r.last as string)}`,
      rows: [
        ...(leg ? [[{ t: `Leg from ${fullDate(leg.start)}` }, { t: legLabel(leg), tone: leg.movePct >= 0 ? "up" as Tone : "down" as Tone }]] : []),
        ...(box ? [[{ t: `Sideways from ${fullDate(box.start)}` }, { t: boxLabel(box) }]] : []),
        ...(r.belowHigh ? [[{ t: "Below the closing high" }, { t: `${r.belowHigh.pct.toFixed(1)}%` }]] : []),
      ] as Cell[][],
      notes: [`${r.boxes.length} sideways stretches, ${r.turns.filter((t) => t.kind === "top").length} falls of 20% or more`],
    });
  } else {
    const v = S.vix;
    const rows: Cell[][] = v.last != null ? [
      [{ t: "VIX" }, { t: v.last.toFixed(2) }],
      [{ t: "Change" }, { t: `${(v.change ?? 0) >= 0 ? "+" : "−"}${Math.abs(v.change ?? 0).toFixed(2)}`, tone: (v.change ?? 0) > 0 ? "warn" : "muted" }],
      [{ t: `${v.closes.length}-session range` }, { t: `${(v.lo as number).toFixed(2)}–${(v.hi as number).toFixed(2)}` }],
    ] : [];
    if (S.vix1d) rows.push([{ t: "VIX1D" }, S.vix1d.value != null ? { t: S.vix1d.value.toFixed(2) } : { t: "not read", tone: "muted" }]);
    if (v.term != null) rows.push([{ t: "VIX3M over VIX" }, { t: v.term.toFixed(2) }]);
    strip = v.last == null && !(S.vix1d?.value != null) ? face(id("strip"), T.strip, { notRead: `Not read: ${shortWhy(v.why)}` }) : face(id("strip"), T.strip, {
      sub: v.closes.length ? `Daily closes to ${fullDate(v.closes[v.closes.length - 1].date)}` : null, spark: v.closes.map((x) => x.close), rows,
    });
  }

  const P = b.periods;
  // One layout for every step: (0DTE: the path's middle line), above, the chop zone, below, then the step's event.
  const cards = P.cards.map((c, k): Face => {
    const fid = `${id("periods")}-${k}`;
    const L = c.read ? readLines(c.read) : null;
    const read: Cell[][] = L ? [[{ t: L.above }], [{ t: L.chop }], [{ t: L.below }]] : [[{ t: `Not read: ${shortWhy(c.pricedWhy ?? "no read", 6)}` }]];
    const ev = eventLine(c.events.map((x) => ({ ...x, day: h === "daily" ? null : wdShort(x.iso) })), E.why);
    const path: Cell[][] = h === "daily" && c.path ? [[{ t: "Path" }, { t: px(c.path.median) }]] : [];
    return face(fid, c.label, { rows: [...path, ...read, [{ t: ev, tone: "muted" }]] });
  });
  const periods = {
    title: T.periods,
    sub: h === "daily" ? (P.basis ? "Heuristic dealer overlay, untested; not a forecast" : tagDay(b.endIso)) : `To ${endFull}`,
    cards: dead ? [] : cards,
    notRead: dead ?? (cards.length ? null : `Not read: ${shortWhy(P.why)}`),
    note: h === "daily" && cards.length ? "Middle line and one standard deviation either side, priced from today's options" : b.roll,
  };
  return { trend, levels, range, expiries, events, strip, periods };
}

export { faceStrings };

const SAMPLE_LINE = "Sample edition: every number here is from the simulated market, not real prices.";
const VIEW_NAME: Record<BoardHorizon, string> = { daily: "0DTE", monthly: "Month", quarterly: "3 Months" };

/** Each card's Details, in plain sentences (also its Copy for AI details). */
export function horizonDetails(b: HorizonBoard): Record<string, string[]> {
  const h = b.horizon;
  const head = `${b.title}. Read ${b.readAtMs != null ? etFullLabel(b.readAtMs) : "time not stated"}. Schwab is the only source for prices and option chains.${b.sample ? ` ${SAMPLE_LINE}` : ""}`;
  const dead = b.state === "not_read" ? [`Not read: ${b.notReadWhy}.`] : [];
  const gap = (part: string) => { const g = b.gaps.find((x) => x.part.startsWith(part)); return g ? `Not built: ${g.part.charAt(0).toLowerCase()}${g.part.slice(1)}, because ${g.why}.` : ""; };
  const trend = [
    head, ...dead,
    ...b.trend.rows.map((r) => r.state === "not_read" ? `${r.tf}: not read (${r.why}).`
      : r.lineName === "pivot" ? `${r.tf}: the price is ${TREND_WORD[r.state]} the ${r.tf.toLowerCase()}'s floor pivot ${px(r.line as number)} (the prior ${r.tf.toLowerCase()}'s high, low and close averaged, from Schwab's daily bars).`
        : `${r.tf}: ${TREND_WORD[r.state]}. "Up" means the last close sits above a 13-bar average that sits above the 15, 20 and 21-bar averages; "down" is the reverse; anything else is mixed.${r.line != null ? ` The 13-bar average is ${px(r.line)}.` : ""}`),
    "Each row names its own measure (a pivot or a moving-average stack); they are not blended into one score and can disagree. A description of where the price sits now, not a forecast.",
  ];
  const L = b.levels;
  const levels = [
    head, ...dead,
    L.oddsWhy ? `Odds not read: ${L.oddsWhy}.` : `Odds are option-priced (risk-neutral, not a forecast): the share of the option-implied distribution of the close${L.expiry ? ` on ${fullDate(L.expiry)}` : ""} at or beyond each level, on its far side from the price, read off the same ${L.gridPoints}-point grid the ${VIEW_NAME[h]} view's odds come from. They carry an expiry, not an n.`,
    ...L.rows.map((r) => `${r.name} ${px(r.price)}: ${r.odds != null ? `${pc(r.odds)} of the distribution closes at or ${r.side} it` : "outside what the grid covers, so no odds"}.`),
    `${planWallNames(b.plan).up}, ${planWallNames(b.plan).down.toLowerCase()} and hold line come from ${L.from ?? "the model"}.${h === "daily" ? " The other rows are the nearest ladder level each way." : " Month R1 and S1 (and R2 and S2 on 3 Months) are the month's floor pivots from the prior month's high, low and close."}`,
    ...(h === "daily" && L.opening ? [`Opening re-read: ${L.opening.inCharge ? `in charge of today's ceiling, floor and turning point${L.opening.lockedAtMs ? `, locked ${etTimeLabel(L.opening.lockedAtMs)}` : ""}` : `not in charge (${L.opening.reason ?? L.opening.state.replace(/_/g, " ")}); the levels are the pre-market map's until 9:35 AM ET`}.`] : []),
    L.holdSide ? `The hold line sits ${L.holdSide} the price.` : "",
    L.holdPlace ? `The hold line sits ${L.holdPlace === "below floor" ? `below the ${planWallNames(b.plan).down.toLowerCase()}` : `above the ${planWallNames(b.plan).up.toLowerCase()}`}: it is the view's turning point (where dealer gamma changes sign) and the ${(L.holdPlace === "below floor" ? planWallNames(b.plan).down : planWallNames(b.plan).up).toLowerCase()} is one strike, two different reads of the same chain, shown as read.` : "",
    gap("Odds that a level is touched"),
  ];
  const R = b.range;
  const range = [
    head, ...dead,
    R.bands.length ? `Option-priced (risk-neutral, not a forecast): the central share of the distribution of the close${R.expiry ? ` on ${fullDate(R.expiry)}` : ""}. ${R.bands.map((x) => `${Math.round(x.coverage * 100)}% between ${px(x.lo)} and ${px(x.hi)}`).join("; ")}.` : `Ranges not read: ${R.why}.`,
    R.byClose ? `By the close ${px(R.byClose.lo)} to ${px(R.byClose.hi)}: the price now plus and minus one standard deviation of today's close from today's expiry's at-the-money straddle (${Math.round(R.byClose.sigma)} points); middle half ${px(R.byClose.midLo)} to ${px(R.byClose.midHi)} (0.6745 of it).` : h === "daily" ? `Today's own move not read: ${R.byCloseWhy}.` : "",
    R.pricedMove ? `Priced move ${px(R.pricedMove.lo)} to ${px(R.pricedMove.hi)}: the price now plus and minus one standard deviation of the view's close (${R.pricedMove.optionPriced ? "option-priced" : "an estimate from the VIX, not option-priced"}).` : "Priced move not read.",
    "These are ranges for the close, not for the high or the low.",
    h === "monthly" ? gap("Week-of-month odds") : "",
  ];
  const expiries = [
    head, ...dead,
    `${EXPIRY_NAMES.above}, ${EXPIRY_WORDS.below} and the dealer gamma sign are Heatseeker's, for that one expiry, except where a row says its sign is the Signals map's; the ${EXPIRY_WORDS.below} is the opposite kind of level to a floor. ${EXPIRY_NAMES.pain} is Outlook's, from open interest. Two tools, so they can differ; neither is adjusted to match the other. The ${planWallNames(b.plan).up.toLowerCase()} and ${planWallNames(b.plan).down.toLowerCase()} are the view's levels, a third measure.`,
    ...b.expiries.rows.map((r) => `${tagDay(r.iso)}${r.tag === "monthly" ? " (monthly expiry)" : r.tag === "quarterly" ? " (quarterly expiry)" : ""}: ${r.status === "expired" ? "settled" : `${EXPIRY_WORDS.below} ${r.putWall != null ? px(r.putWall) : "n/a"}, ${EXPIRY_WORDS.above} ${r.callWall != null ? px(r.callWall) : "n/a"}${r.wallsWhy ? ` (not read: ${r.wallsWhy})` : ` (${readWhenYear(r.readAtMs, b.nowMs)})`}; ${EXPIRY_WORDS.pain} ${r.maxPain != null ? px(r.maxPain) : `n/a (${r.maxPainWhy})`}; ${dealerFace(r.sign).toLowerCase()}${r.signMap ? ` (the Signals map of this expiry, ${readWhenYear(r.signMap.atMs, b.nowMs)})` : ""}`}.`),
    h === "monthly" ? "Listed: the last expiry of each week to the month's end; M marks the monthly (third Friday) expiry." : h === "quarterly" ? "Listed: each monthly (third Friday) expiry to the end of the 3 months." : "",
    "Long gamma: dealer hedging tends to slow moves. Short gamma: it tends to speed them up. A model convention (calls dealer-long, puts dealer-short), not observed positions.",
  ];
  const events = [
    head,
    E(b),
    `Events come from ${b.events.from}; an estimated date says so.`,
    FED_TENTATIVE,
    h === "monthly" ? gap("Earnings beyond") : h === "quarterly" ? gap("Earnings in the window") : "",
  ];
  const S = b.strip;
  const strip = h === "quarterly"
    ? [head, S.years?.regimes?.first ? `Schwab's daily $SPX closes from ${longDate(S.years.regimes.first)} to ${longDate(S.years.regimes.last as string)} on the years zoom's rules (shared/priceRegimes.ts): a sideways stretch is 3 years or more inside a range; a leg runs between them; a fall is 20% or more from a closing high. Counts of what happened, not a forecast for the current stretch.` : `Years context not read: ${S.years?.why}.`,
      ...(S.years?.regimes?.legs.slice(-3).map((l) => `Leg ${longDate(l.start)} to ${longDate(l.end)}: ${legLabel(l)}.`) ?? []), gap("Quarter pivots")]
    : [head, S.vix.closes.length ? `Schwab's daily $VIX closes, the last ${S.vix.closes.length} sessions, from ${fullDate(S.vix.closes[0].date)} to ${fullDate(S.vix.closes[S.vix.closes.length - 1].date)}.` : `VIX history not read: ${S.vix.why}.`,
      S.vix.term != null ? `VIX3M over VIX is ${S.vix.term.toFixed(3)}: above 1, three-month volatility is priced over one-month volatility, the usual calm shape; under 1, near-term fear is priced higher.` : "VIX3M over VIX was not read.",
      ...(S.vix1d ? [S.vix1d.value != null ? `VIX1D ${S.vix1d.value.toFixed(2)} (Schwab $VIX1D, ${readWhenYear(S.vix1d.asOfMs, b.nowMs)}): the market's one-day volatility gauge.` : `VIX1D not read: ${S.vix1d.why}.`] : []),
      gap("A forward band")];
  const P = b.periods;
  const periods = h === "daily"
    ? [head, ...dead, P.cards.length ? `Heatseeker's 0DTE path to the close (server/odteForward.ts), ${P.basis ?? "a dealer overlay"}. The middle line is the price now moved by those rules; the band is one standard deviation either side from today's at-the-money implied volatility. A drawing of the rules, not a forecast.` : `Path not read: ${P.why}.`,
      ...P.cards.map((c) => `${c.label}: middle line ${px((c.path as PathPoint).median)}, one standard deviation ${px((c.path as PathPoint).dn1)} to ${px((c.path as PathPoint).up1)}.`), gap("Hold and fail levels")]
    : [head, ...dead, ...(b.roll ? [`${b.roll}: the Month view runs to the next monthly expiry so it always spans at least a week of sessions.`] : []),
      `Each card is one ${h === "monthly" ? "week, to its last expiry" : "month, to its monthly expiry"}: "By its close" is the price now plus and minus one standard deviation of that expiry's close from its own at-the-money straddle; "Middle half" is 0.6745 of it. A range for the close, not the high or the low; nothing is scaled from another expiry.`,
      ...P.cards.map((c) => `${c.label}: ${c.priced ? `${px(c.priced.lo)} to ${px(c.priced.hi)} (one standard deviation, ${Math.round(c.priced.sigma)} points)` : `priced range not read (${c.pricedWhy})`}; ${EXPIRY_WORDS.below} ${c.putWall != null ? px(c.putWall) : "n/a"}, ${EXPIRY_WORDS.above} ${c.callWall != null ? px(c.callWall) : "n/a"}, ${EXPIRY_WORDS.pain} ${c.maxPain != null ? px(c.maxPain) : "n/a"}; ${c.events.length ? `events ${c.events.map((e) => `${wdShort(e.iso)} ${e.title}${e.time ? ` ${e.time}` : ""}`).join("; ")}` : "no event listed"}.`),
      gap(h === "monthly" ? "Week-of-month" : "Earnings in the window")];
  const clean = (xs: string[]) => xs.filter(Boolean).map((x) => x);
  const out: Record<string, string[]> = {};
  out[cardId(h, "trend")] = clean(trend); out[cardId(h, "levels")] = clean(levels); out[cardId(h, "range")] = clean(range); out[cardId(h, "expiries")] = clean(expiries);
  out[cardId(h, "events")] = clean(events); out[cardId(h, "strip")] = clean(strip); out[cardId(h, "periods")] = clean(periods);
  return out;
}

/** Every event of the window in one sentence (Details), or why none. */
function E(b: HorizonBoard): string {
  if (b.events.why) return `Events not read: ${b.events.why}.`;
  if (!b.events.rows.length) return "No scheduled event is listed in the window.";
  return `Events: ${b.events.rows.map((e) => `${tagDay(e.iso)} ${e.title}${e.time ? ` ${e.time}` : ""}${e.estimated ? " (date estimated by a cadence rule)" : ""}`).join("; ")}.`;
}

export interface HorizonAi { title: string; order: number; read: string; states: string[]; figures: Array<{ label: string; value: string; n?: number | null; tag?: string | null }> }

/** Each card's Copy for AI block (its details are horizonDetails). */
export function horizonAi(b: HorizonBoard): Record<string, HorizonAi> {
  const f = horizonFaces(b), h = b.horizon;
  const states = [b.state.replace(/_/g, " "), ...(b.sample ? ["sample data"] : [])];
  const read = (x: Face) => faceStrings(x).join(" · ");
  const board = `${VIEW_NAME[h]} board`;
  const mk = (k: BoardKind, order: number, x: Face, figures: HorizonAi["figures"] = []): HorizonAi => ({ title: `${CARD_TITLE[h][k]} (${board})`, order, read: read(x), states: x.notRead ? [...states, "not read"] : states, figures });
  const out: Record<string, HorizonAi> = {};
  out[cardId(h, "trend")] = mk("trend", 6, f.trend, b.trend.rows.filter((r) => r.line != null).map((r) => ({ label: `${r.tf} ${r.lineName}`, value: px(r.line as number), tag: TREND_WORD[r.state] })));
  out[cardId(h, "levels")] = mk("levels", 7, f.levels, b.levels.rows.map((r) => ({ label: `${r.name} ${px(r.price)}, close at or ${r.side}`, value: r.odds != null ? pc(r.odds) : "n/a", tag: r.odds != null ? `option-priced${b.levels.expiry ? `, expiry ${fullDate(b.levels.expiry)}` : ""}` : "not read" })));
  out[cardId(h, "range")] = mk("range", 8, f.range, b.range.bands.map((x) => ({ label: `Central ${Math.round(x.coverage * 100)}% of the close`, value: `${px(x.lo)} to ${px(x.hi)}`, tag: "option-priced" })));
  out[cardId(h, "expiries")] = mk("expiries", 9, f.expiries, b.expiries.rows.filter((r) => r.status === "ahead").flatMap((r) => [
    ...(r.callWall != null ? [{ label: `${EXPIRY_NAMES.above} ${fullDate(r.iso)}`, value: px(r.callWall), tag: "Heatseeker" }] : []),
    ...(r.putWall != null ? [{ label: `${EXPIRY_NAMES.below} ${fullDate(r.iso)}`, value: px(r.putWall), tag: "Heatseeker" }] : []),
    ...(r.maxPain != null ? [{ label: `${EXPIRY_NAMES.pain} ${fullDate(r.iso)}`, value: px(r.maxPain), tag: "Outlook" }] : []),
  ]));
  out[cardId(h, "events")] = mk("events", 10, f.events);
  out[cardId(h, "strip")] = mk("strip", 5, f.strip);
  out[cardId(h, "periods")] = { title: `${CARD_TITLE[h].periods} (${board})`, order: 11, read: f.periods.cards.map(read).join(" | ") || f.periods.notRead || "not read", states, figures: [] };
  return out;
}

// ── The share image ─────────────────────────────────────────────────────────

const sentence = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const HORIZON_HEAD: Record<BoardHorizon, string> = { daily: "0DTE", monthly: "Month", quarterly: "3 Months" };

/** The share card of the view (the 16:9 card by default; "full" for the 2000 by 1300 picture). */
export function horizonImageSpec(b: HorizonBoard, format: ShareFormat = "card"): ShareCardSpec {
  const F = SHARE_FORMATS[format];
  const h = b.horizon, p = b.plan;
  const dead = b.state === "not_read" ? `Not read: ${shortWhy(b.notReadWhy)}` : null;
  const L = b.levels;
  const wn = planWallNames(b.plan), key = [wn.up, "Hold line", wn.down];
  const levelRows = [...L.rows.filter((r) => key.includes(r.name)), ...L.rows.filter((r) => !key.includes(r.name))].slice(0, 3).sort((x, y) => y.price - x.price);
  const R = b.range;
  const ex = b.expiries.rows.filter((r) => r.status === "ahead");
  const wk = ex.find((r) => r.iso === b.endIso) ?? ex[ex.length - 1] ?? null;
  const blocks = {
    levels: { label: "Key levels", sub: L.oddsWhy || !L.expiry ? `close odds not read: ${shortWhy(L.oddsWhy ?? "no option-priced grid", 6)}` : `close odds, ${fullDate(L.expiry)}`, notRead: dead ?? (levelRows.length ? null : "No level read"),
      rows: levelRows.map((r) => ({ name: r.name, value: px(r.price), note: r.odds != null ? `close ${r.side} ${pc(r.odds)}` : null, tone: r.kind === "hold" ? "accent" as const : undefined })) },
    range: { label: R.bands.length || R.byClose || R.pricedMove?.optionPriced ? "Priced range" : "Estimated range", sub: R.expiry && R.bands.length ? `option-priced, ${fullDate(R.expiry)}` : R.bands.length || R.pricedMove?.optionPriced || R.byClose ? "option-priced" : "from VIX",
      notRead: dead ?? (R.bands.length || R.pricedMove || R.byClose ? null : `Not read: ${shortWhy(R.why, 6)}`),
      rows: R.bands.length ? R.bands.map((x) => ({ name: `Central ${Math.round(x.coverage * 100)}%`, value: span(x.lo, x.hi) }))
        : R.byClose ? [{ name: "By the close", value: span(R.byClose.lo, R.byClose.hi) }, { name: "Middle half", value: span(R.byClose.midLo, R.byClose.midHi) }]
          : R.pricedMove ? [{ name: "One standard deviation", value: span(R.pricedMove.lo, R.pricedMove.hi) }] : [] },
    trend: { label: "Trend", sub: "against pivots and 13-bar averages", compact: true, notRead: dead, rows: b.trend.rows.map((r) => ({ name: r.tf, value: sentence(TREND_WORD[r.state]), note: r.line != null ? `${r.lineName === "pivot" ? "pivot" : "line"} ${px(r.line)}` : null, tone: r.state === "above" || r.state === "up" ? "up" as const : r.state === "below" || r.state === "down" ? "down" as const : "muted" as const })) },
    walls: { label: "Expiry levels", sub: wk ? `${tagDay(wk.iso)} expiry` : null, notRead: dead ?? (wk && (wk.callWall != null || wk.putWall != null || wk.maxPain != null) ? null : `Not read: ${shortWhy(wk?.wallsWhy ?? "no expiry left in the window")}`),
      rows: wk ? [{ name: EXPIRY_NAMES.above, value: wk.callWall != null ? px(wk.callWall) : dash, tone: "call" as const }, { name: EXPIRY_NAMES.below, value: wk.putWall != null ? px(wk.putWall) : dash, tone: "put" as const }, { name: EXPIRY_NAMES.pain, value: wk.maxPain != null ? px(wk.maxPain) : dash }] : [] },
  } satisfies Record<string, RailBlock>;
  // Four blocks on both formats (review of #382: the owner's reference had the trend): the trend compact, two to a line.
  const rail: RailBlock[] = [blocks.trend, blocks.levels, blocks.range, blocks.walls];
  const P = b.periods;
  // One structure for every step (owner, Monday, December 14, 2026, 2:41 AM ET): up, the chop zone, down, the event.
  // Five steps at most, so every line is whole; on 0DTE spread through the session with the close kept.
  // A dropped hour's events move to the next hour shown.
  const pick = P.cards.length <= 5 ? P.cards.map((_, k) => k) : h === "daily" ? [0, 1, 2, 3, 4].map((k) => Math.round((k * (P.cards.length - 1)) / 4)) : [0, 1, 2, 3, 4];
  const five = pick.map((k, j) => (h === "daily" ? { ...P.cards[k], events: P.cards.slice(j ? pick[j - 1] + 1 : 0, k + 1).flatMap((c) => c.events) } : P.cards[k]));
  const label = (c: PeriodCard) => (h === "daily" ? c.label : h === "monthly" ? `Week to ${md(c.iso)}` : `To ${md(c.iso)}, ${c.iso.slice(0, 4)}`);
  const cards: StripCard[] = five.map((c) => {
    // The event on its own line with its Eastern time; on Month and 3 Months its date first (no weekday, to fit the card).
    const ev = eventLine(c.events.map((e) => ({ ...e, day: h === "daily" ? null : wdShort(e.iso) })), b.events.why, { short: true });
    const why = c.read ? null : c.pricedWhy ? shortWhy(c.pricedWhy, 6) : null;
    const tag = h === "monthly" ? earlyCloseTag(c.iso) : null;
    return { label: label(c), tag, lines: stepLines(c.read, why, ev), muted: !c.read || !!c.read.why };
  });
  const note = h === "daily" ? null : latestPivotsNote(five.map((c) => ({ name: md(c.iso), latestAsOf: c.read?.latestAsOf })), h === "monthly" ? "week" : "month");
  const stripTitle = h === "daily" ? "Hour by hour: levels up and down inside the 0DTE path's band (Heatseeker's dealer overlay, heuristic, one standard deviation), and the chop zone between them"
    : h === "monthly" ? "Week by week: levels up and down inside each week's priced range (one standard deviation), and the chop zone between them"
      : "Month by month: levels up and down inside each expiry's priced range (one standard deviation), and the chop zone between them";
  const horizon = h === "daily" ? `0DTE · ${longDay(b.endIso)}` : `${HORIZON_HEAD[h]} · ${fullDate(b.startIso)} to ${fullDate(b.endIso)}`;
  return {
    format, file: `batcave-spx-${HKEY[h]}-${b.endIso}${format === "full" ? "-full" : ""}`, width: F.width, height: F.height, scale: F.scale, minTextPx: minTextPxOf(format),
    ticker: "SPX", price: b.spot != null ? px(b.spot) : null, change: dayChange(b.spot, b.closes, b.nowMs),
    horizon, asOf: `As of ${b.readAtMs != null ? etFullLabel(b.readAtMs).replace(" Eastern,", " ET,") : "a time not stated"}`,
    chips: [...(STATE_CHIP[b.state] && b.state !== "not_read" ? [STATE_CHIP[b.state] as string] : []), ...(b.roll ? [`rolled from ${md(monthlyTargetAt(b.nowMs).rolledFrom!)}`] : [])], sample: b.sample,
    chart: dead ? null : b.chart, chartNotRead: dead ? `Chart not read: ${shortWhy(b.notReadWhy)}` : b.chart ? null : "Chart not read: no price read",
    rail,
    strip: { title: stripTitle, cards: dead ? [] : cards, notRead: dead ?? (cards.length ? null : `Not read: ${shortWhy(P.why)}`), note: dead || !note ? null : `Steps to ${note}` },
    ladders: dead ? [] : [ladderLine("Ladder up", p.ladders.up.map((r) => r.price)), ladderLine("Ladder down", p.ladders.down.map((r) => r.price))],
    mark: SHARE_MARK, notice: SHARE_NOTICE,
  };
}

/** Every string the board can show, copy or draw. */
export function horizonBoardStrings(b: HorizonBoard): string[] {
  const f = horizonFaces(b), d = horizonDetails(b), ai = horizonAi(b);
  return [
    ...[f.trend, f.levels, f.range, f.expiries, f.events, f.strip, ...f.periods.cards].flatMap(faceStrings), f.periods.title, f.periods.sub, f.periods.notRead ?? "", f.periods.note ?? "",
    ...Object.values(d).flat(), ...Object.values(ai).flatMap((a) => [a.title, a.read, ...a.states, ...a.figures.map((x) => `${x.label} ${x.value} ${x.tag ?? ""}`)]),
    ...shareCardTexts(horizonImageSpec(b, "card")), ...shareCardTexts(horizonImageSpec(b, "full")),
  ].filter(Boolean);
}

/** The first banned word in any string of the board, or null. */
export function horizonBannedWord(b: HorizonBoard): { word: string; text: string } | null {
  for (const s of horizonBoardStrings(b)) { const m = BANNED_WORDS_RE.exec(s); if (m) return { word: m[1], text: s }; }
  return null;
}

/** The expiries a view lists: today's; each week's last expiry to the month's end; each monthly expiry to the 3-month end. */
export function boardExpiries(h: BoardHorizon, startIso: string, endIso: string): Array<{ iso: string; tag: BoardExpiryIn["tag"] }> {
  if (h === "daily") return [{ iso: endIso, tag: "daily" }];
  const out: Array<{ iso: string; tag: BoardExpiryIn["tag"] }> = [];
  const tf = (y: number, m0: number) => { const first = new Date(Date.UTC(y, m0, 1, 12)); const off = (5 - first.getUTCDay() + 7) % 7; return new Date(Date.UTC(y, m0, 1 + off + 14, 12)).toISOString().slice(0, 10); };
  const onOrBefore = (iso: string) => { let d = iso; for (let k = 0; k < 7 && !isTradingDay(d); k++) d = addDays(d, -1); return d; };
  const monthlyOf = (iso: string) => onOrBefore(tf(+iso.slice(0, 4), +iso.slice(5, 7) - 1));
  const tagOf = (iso: string): BoardExpiryIn["tag"] => (iso === monthlyOf(iso) ? ([3, 6, 9, 12].includes(+iso.slice(5, 7)) ? "quarterly" : "monthly") : "weekly");
  if (h === "monthly") {
    let d = startIso;
    for (let k = 0; k < 8 && d <= endIso; k++) {
      const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
      const fri = addDays(d, (5 - dow + 7) % 7);
      const last = onOrBefore(fri < endIso ? fri : endIso);
      if (last >= startIso && !out.some((x) => x.iso === last)) out.push({ iso: last, tag: tagOf(last) });
      d = addDays(fri, 3);
    }
    return out;
  }
  let y = +startIso.slice(0, 4), m = +startIso.slice(5, 7) - 1;
  for (let k = 0; k < 6; k++) {
    const iso = onOrBefore(tf(y, m));
    if (iso >= startIso && iso <= endIso) out.push({ iso, tag: tagOf(iso) });
    m++; if (m > 11) { m = 0; y++; }
  }
  return out;
}

/** The days a board's events are read for (0DTE: the session; otherwise the window). */
export const nextSessionOf = (iso: string) => (isTradingDay(iso) ? iso : nextTradingDay(iso));
export { holidayName };
