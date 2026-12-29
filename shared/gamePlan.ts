// shared/gamePlan.ts
//
// The Game plan card on the Models tab, one per view (Today/0DTE, Week, Month, 3M), laid out like the weekly plan
// the owner's friend sends him (owner, Sunday, December 13, 2026, 1:29 AM ET). Pure: the server gathers the inputs
// (server/gamePlan.ts) from what the tab already computes and this lays them out. It invents no new math:
//   - hold line: the view's turning point (else its pivot), with the option-level record when it grades that level
//   - priced move: the view's own scenario ends (spot plus and minus one standard deviation of this view's close)
//   - odds bands: the central 50% and 80% of the view's option-implied distribution, read off the one CDF grid
//     /api/models publishes for the view (audit.impliedCdfGrid), the same grid its odds come from
//   - ceiling and floor, and the next level past each, from the levels the view's chart draws
//   - ladders: those levels above and below the price, nearest first, up to seven each way
//   - expiry line: Heatseeker's calming above and swing below of the view's expiry, and Outlook's expiry max pain
//   - dealer line: the sign of Heatseeker's net dealer gamma at the price for that expiry
// Every rule is in shared/gamePlanRules.ts. The card's words come only from here (gamePlanFace, gamePlanDetails).

import { routeLevels } from "./modelFractal";
import { modelLevelTag, modelSetGroups, modelWallCalc, setGroupsText, type LevelSetGroup, type LevelSourceLike } from "./modelLevelWords";
import { levelCalcName, levelCalcWord, levelSetLabel } from "./levelPlainName";
import { levelSetChip, type SetRef } from "./levelBook";
import { fullDate } from "./fullDate";
import { etTimeLabel } from "./etTime";
import { addDays, dayOfWeek, etDate, isRegularSessionOpen, isTradingDay, nextTradingDay, sessionCloseMs, weekLastTradingDay } from "./exchangeCalendar";
import {
  BAND_INNER, BAND_OUTER, BANNED_WORDS_RE, GAME_PLAN_RULES, GAME_PLAN_RULES_VERSION, LADDER_LEFT_OUT_KINDS, LADDER_MAX, LADDER_SAME_SHARE,
  PART_STALE_MS, PLAN_VIEW_NAME, TOUCH_AWAY_PTS, type PlanView,
} from "./gamePlanRules";

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
/** An index level the way the tab writes it: "7,066". */
export const px = (x: number) => Math.round(x).toLocaleString("en-US");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const md = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;

// ── The window a plan is for ────────────────────────────────────────────────

export interface PlanWindow {
  view: PlanView;
  /** First and last session of the window (New York dates). */
  startIso: string;
  endIso: string;
  /** "week of Dec 14–18, 2026", "Dec 14, 2026" (0DTE), "month to Jan 15, 2027", "3 months to Mar 19, 2027". */
  label: string;
  /** Stable key: one plan per view and window ("weekly:2026-12-14"). */
  key: string;
}

/** The session a view projects at an instant: today's while it is open or yet to open, else the next. */
export function planSession(nowMs: number): string {
  const today = etDate(nowMs);
  if (!isTradingDay(today)) return nextTradingDay(today);
  // 4:00 PM ET, 1:00 PM on a half day.
  return nowMs < (sessionCloseMs(today) ?? Number.POSITIVE_INFINITY) ? today : nextTradingDay(today);
}

/** Monday of the week that holds `iso`. */
export const mondayOfIso = (iso: string) => addDays(iso, -((dayOfWeek(iso) + 6) % 7));

/** The last trading day on or before `iso`. */
export function tradingOnOrBeforeIso(iso: string): string {
  let d = iso;
  for (let i = 0; i < 10 && !isTradingDay(d); i++) d = addDays(d, -1);
  return d;
}

/**
 * The window of each view at an instant. Today: the session the view projects. Week: the Monday-to-Friday week that
 * holds that session. Month and 3M: from that session to the view's own last date (the server's targetIso), so the
 * window ends where its priced move does.
 */
export function planWindow(view: PlanView, nowMs: number, targetIso: string | null | undefined): PlanWindow {
  const session = planSession(nowMs);
  if (view === "daily") return { view, startIso: session, endIso: session, label: fullDate(session), key: `daily:${session}` };
  if (view === "weekly") {
    const mon = mondayOfIso(session);
    let start = mon;
    for (let i = 0; i < 5 && !isTradingDay(start); i++) start = addDays(start, 1);
    const end = weekLastTradingDay(start) ?? addDays(mon, 4);
    const fri = addDays(mon, 4);
    const sameMonth = mon.slice(0, 7) === fri.slice(0, 7);
    const label = `week of ${md(mon)}–${sameMonth ? +fri.slice(8, 10) : md(fri)}, ${fri.slice(0, 4)}`;
    return { view, startIso: start, endIso: end, label, key: `weekly:${mon}` };
  }
  const known = !!targetIso && /^\d{4}-\d{2}-\d{2}$/.test(targetIso);
  const end = tradingOnOrBeforeIso(known ? (targetIso as string) : session);
  const span = view === "monthly" ? "month" : "3 months";
  const label = known ? `${span} to ${fullDate(end)}` : `${span} from ${fullDate(session)}`;
  return { view, startIso: session, endIso: end, label, key: `${view}:${end}` };
}

/**
 * The Week view's own last date when it falls outside the plan's titled week, else null (one rule for the Game plan
 * and the week board, server/weekBoard.ts). From Friday's close to midnight Eastern, and on a holiday Friday, the
 * plan's window is already next week (planSession) while /api/models still prices the week that ended
 * (server/horizonDates.ts): the view's levels, odds and priced move are then another week's.
 */
export function staleWeekOf(window: Pick<PlanWindow, "view" | "key">, targetIso: string | null | undefined): string | null {
  if (window.view !== "weekly" || typeof targetIso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(targetIso)) return null;
  const mon = window.key.replace(/^weekly:/, "");
  return targetIso >= mon && targetIso <= addDays(mon, 4) ? null : targetIso;
}
/** Why the week's levels are not read while the Week view still prices another week. */
export const staleWeekWhy = (endedIso: string) => `the Week view still prices the week that ended ${fullDate(endedIso)}`;

// ── Inputs ──────────────────────────────────────────────────────────────────

export interface PlanLevelIn { kind: string; price: number; band?: { low: number; high: number } }
export interface CdfPoint { k: number; p: number }

export interface GamePlanInputs {
  view: PlanView;
  nowMs: number;
  /** The view as /api/models served it; null when it was not built. */
  model: null | {
    spot: number;
    asOfMs: number;
    targetIso: string | null;
    /** "live" or "last-close" (the copy built after the last close, served when a live build failed). */
    session: "live" | "last-close";
    /** A stored build served after a failed live build. */
    stale: boolean;
    chainStale: boolean;
    chainLastSession: boolean;
    chainAsOfMs: number | null;
    levels: PlanLevelIn[];
    vix: number | null;
    /** The view's scenario ends: spot plus and minus one standard deviation of this view's close. */
    pricedMove: { hi: number; lo: number; oneSigma: number; source: string | null; expiry: string | null } | null;
    /** Only when the view's odds are option-priced (risk-neutral-implied). */
    cdf: { expiry: string | null; points: CdfPoint[] } | null;
    oddsSource: string | null;
    /** Where the ceiling, floor and turning point come from, in words ("the Signals map", "the opening re-read locked at 10:00 AM ET"). */
    levelsFrom: string | null;
    /** When the Signals map (or the re-read) behind the shared levels was read; left out by an older caller. */
    levelsAtMs?: number | null;
    /** Week, Month and 3M (owner review, Sunday, December 20, 2026, R-M11): the 0DTE view's own ceiling, floor and
     *  turning point with their read time, so the view's levels sit beside today's. Null on the 0DTE view or unread. */
    today?: { ceiling: number | null; floor: number | null; hold: number | null; asOfMs: number | null; /** Where they come from, in the words of levelsFrom. */ from?: string | null } | null;
    /** The view's own hedging side when it is the Signals map's of one expiry (server/models.ts sideSet); null = its own count of many. */
    side?: { sign: 1 | -1 | null; expiry: string; readAtMs: number | null } | null;
  };
  modelReason: string | null;
  /** The last completed session's close before the window, from Schwab's daily bars. */
  priorClose: { price: number; date: string } | null;
  /** The chart's pivots, recent highs and lows and unusual-volume areas for this view. */
  fractal: { levels: PlanLevelIn[]; notes: string[]; reason: string | null };
  /** The option-level record's row for the turning point (0DTE morning map only). */
  record: { state: "ok" | "none" | "not_read"; reason: string | null; turningPoint: { touches: number; held: number; broke: number } | null };
  /** Heatseeker's map of the view's expiry. */
  heat: { state: "ok" | "not_read"; reason: string | null; expiry: string | null; callWall: number | null; putWall: number | null; sign: 1 | -1 | null; readAtMs: number | null; stale: boolean; lastSession: boolean };
  /** Outlook's max pain for the view's expiry. */
  maxPain: { state: "ok" | "not_read"; reason: string | null; expiry: string | null; value: number | null; readAtMs: number | null };
  /** Week only: the day-of-week timing test's line, or why none (shared/dowTiming.ts timingLine). */
  timing: { show: boolean; face: string | null; detail: string } | null;
}

// ── The plan ────────────────────────────────────────────────────────────────

export type GamePlanState = "ok" | "partial" | "last_session" | "closed" | "stale" | "not_read";
export interface PlanRung { price: number; kind: string; name: string; also: string[] }
export interface Band { lo: number; hi: number; coverage: number }

export interface GamePlan {
  version: string;
  view: PlanView;
  window: PlanWindow;
  state: GamePlanState;
  /** Parts not read, each with why (the partial state lists them). */
  missing: Array<{ part: string; why: string }>;
  readAtMs: number | null;
  nowMs: number;
  spot: number | null;
  priorClose: { price: number; date: string } | null;
  vix: number | null;
  hold: { price: number; kind: "turning point" | "pivot"; from: string; record: { held: number; of: number; broke: number } | null; recordWhy: string } | null;
  pricedMove: { lo: number; hi: number; byIso: string; source: string | null; optionPriced: boolean } | null;
  bands: { inner: Band; outer: Band; expiry: string | null; gridPoints: number } | null;
  bandsWhy: string | null;
  ceiling: { price: number; next: PlanRung | null } | null;
  floor: { price: number; next: PlanRung | null } | null;
  ladders: { up: PlanRung[]; down: PlanRung[] };
  expiry: { iso: string | null; putWall: number | null; callWall: number | null; maxPain: number | null; wallsWhy: string | null; maxPainWhy: string | null; wallsAtMs: number | null; maxPainAtMs: number | null };
  dealer: { sign: 1 | -1 | null; atMs: number | null; expiry: string | null; why: string | null; /** "map": the view's own side, read from the Signals map of this same expiry; else Heatseeker's map of it. */ from?: "map" };
  timing: { show: boolean; face: string | null; detail: string } | null;
  levelsFrom: string | null;
  /** When the Signals map's levels were read, and when the view's own chain was: two sets, two times. */
  levelsAtMs?: number | null;
  chainAsOfMs?: number | null;
  /** The 0DTE view's levels beside this view's (Week, Month and 3M only), as read; null when not read. */
  today?: { ceiling: number | null; floor: number | null; hold: number | null; asOfMs: number | null; /** Where they come from, in the words of levelsFrom. */ from?: string | null } | null;
  notReadWhy: string | null;
  /**
   * Week only: the ended week's last date while the Week view still prices it under next week's title (staleWeekOf).
   * The hold line, ceiling, floor, ladders, priced move, bands, expiry line and dealer line are then left out.
   */
  staleWeek?: string | null;
}

/**
 * The price where P(close <= k) on the grid first reaches q, read by straight lines between grid points; null when q
 * is outside what the grid covers.
 */
export function cdfQuantile(points: ReadonlyArray<CdfPoint>, q: number): number | null {
  const pts = points.filter((x) => fin(x.k) && fin(x.p)).slice().sort((a, b) => a.k - b.k);
  if (pts.length < 2 || !(q > 0 && q < 1)) return null;
  if (q < pts[0].p || q > pts[pts.length - 1].p) return null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (b.p >= q) {
      if (b.p === a.p) return a.k;
      return a.k + ((q - a.p) / (b.p - a.p)) * (b.k - a.k);
    }
  }
  return null;
}

/** The central `coverage` of the distribution: from its (1 - c)/2 quantile to its (1 + c)/2 quantile. */
export function centralBand(points: ReadonlyArray<CdfPoint>, coverage: number): Band | null {
  const lo = cdfQuantile(points, (1 - coverage) / 2), hi = cdfQuantile(points, (1 + coverage) / 2);
  return lo != null && hi != null && hi > lo ? { lo, hi, coverage } : null;
}

/** Both bands off one grid, or why not. */
export function oddsBands(cdf: { expiry: string | null; points: CdfPoint[] } | null, oddsSource: string | null): { bands: GamePlan["bands"]; why: string | null } {
  if (!cdf || oddsSource !== "risk-neutral-implied") return { bands: null, why: "the view's odds are not option-priced right now (no accepted option-implied distribution), so no band is read" };
  const inner = centralBand(cdf.points, BAND_INNER), outer = centralBand(cdf.points, BAND_OUTER);
  if (!inner || !outer) return { bands: null, why: "the option-implied grid does not reach both bands" };
  return { bands: { inner, outer, expiry: cdf.expiry, gridPoints: cdf.points.length }, why: null };
}

/**
 * Where a plan's levels come from, read off its own source line (server/gamePlan.ts levelsFromWords): the names taken from
 * the Signals map or the opening re-read, and the names that are the model's own count. An unknown source is all its own.
 */
export function planLevelSource(levelsFrom: string | null | undefined): LevelSourceLike & { shared: string[]; own: string[] } {
  const s = String(levelsFrom ?? ""), all = ["ceiling", "floor", "turning point"];
  if (!/Signals map|opening re-read/.test(s)) return { shared: [], own: all };
  const m = /;\s*([^;]+): the model's own count/.exec(s) ?? /The ([^.;]+?) (?:is|are) this model's own/.exec(s);
  const own = m ? all.filter((x) => m[1].split(/,\s*| and /).map((y) => y.trim()).includes(x)) : [];
  return { shared: all.filter((x) => !own.includes(x)), own };
}
/**
 * The names of a plan's level above and level below: "Ceiling" and "Floor" where the view reads them from the Signals map
 * (or the opening re-read), "Call wall" and "Put wall" where they are the model's own count (shared/levelPlainName.ts).
 */
export function planWallNames(p: { levelsFrom?: string | null }): { up: string; down: string } {
  const src = planLevelSource(p.levelsFrom);
  return { up: levelCalcName(modelWallCalc("callWall", src)!), down: levelCalcName(modelWallCalc("putWall", src)!) };
}
/** One expiry's levels, as Heatseeker's map and Outlook's read name them (shared/levelPlainName.ts). */
export const EXPIRY_NAMES = { above: levelCalcName("map-calming-above"), below: levelCalcName("map-swing-below"), pain: levelCalcName("max-pain-expiry") } as const;
export const EXPIRY_WORDS = { above: levelCalcWord("map-calming-above"), below: levelCalcWord("map-swing-below"), pain: levelCalcWord("max-pain-expiry") } as const;
/** True for one expiry's level: it belongs to that expiry, so its tag carries the date. */
export const isExpiryName = (name: string): boolean => name === EXPIRY_NAMES.above || name === EXPIRY_NAMES.below || name === EXPIRY_NAMES.pain;
/** The plan's tiles by the set each level was read from, for the chips: the Signals map's levels at the map's time, the model's own count at its chain's. */
export const planSetGroups = (p: Pick<GamePlan, "view" | "levelsFrom" | "hold" | "ceiling" | "floor" | "levelsAtMs" | "chainAsOfMs" | "readAtMs">): LevelSetGroup[] =>
  modelSetGroups(p.view, [...(p.hold?.kind === "turning point" ? ["zeroGamma"] : []), ...(p.ceiling ? ["callWall"] : []), ...(p.floor ? ["putWall"] : [])], planLevelSource(p.levelsFrom),
    { sharedAtMs: p.levelsAtMs !== undefined ? p.levelsAtMs : p.readAtMs, ownAtMs: p.chainAsOfMs !== undefined ? p.chainAsOfMs : p.readAtMs });

/** A level's name on the ladder: the chart's own tag in sentence case ("WEEK R1" stays, "CEILING" reads "Ceiling"). */
export function rungName(kind: string, source?: LevelSourceLike | null): string {
  const calc = modelWallCalc(kind, source);
  if (calc) return levelCalcName(calc);
  const t = modelLevelTag(kind);
  if (!/^[A-Z0-9 -]+$/.test(t)) return t;
  const low = t.toLowerCase().replace(/\b([rs])(\d)\b/g, (_m, a: string, d: string) => `${a.toUpperCase()}${d}`);
  return low.charAt(0).toUpperCase() + low.slice(1);
}

/**
 * The ladders: every level the view's chart draws (a volume area at its edge nearest the price), above and below
 * the price, nearest first, up to LADDER_MAX each way, with levels within LADDER_SAME_SHARE of the price merged
 * into the nearer-listed rung. Also returns the full ordered sets (for the next level past the ceiling and floor).
 */
/** A level this close to the price (index points) is not a ladder rung. */
export const LADDER_AT_PRICE_PTS = 1;
export function planLadders(levels: ReadonlyArray<PlanLevelIn>, spot: number, source?: LevelSourceLike | null): { up: PlanRung[]; down: PlanRung[]; allUp: PlanRung[]; allDown: PlanRung[] } {
  // A level within a point of the price is where the price is, not a rung up or down (review of #382: "Ladder down
  // 7,552" under a price of 7,552.55).
  const set = routeLevels(levels.filter((l) => !LADDER_LEFT_OUT_KINDS.includes(l.kind) && fin(l.price) && l.price > 0 && Math.abs(l.price - spot) > LADDER_AT_PRICE_PTS), spot);
  const same = LADDER_SAME_SHARE * spot;
  const side = (dir: 1 | -1): PlanRung[] => {
    const xs = set.filter((l) => (l.price - spot) * dir > 0).sort((a, b) => (a.price - b.price) * dir);
    const out: PlanRung[] = [];
    for (const l of xs) {
      const name = rungName(l.kind, source) + (l.edge ? ` (${l.edge} edge)` : "");
      const hit = out.find((o) => Math.abs(o.price - l.price) <= same);
      if (hit) { if (!hit.also.includes(name) && hit.name !== name) hit.also.push(name); continue; }
      out.push({ price: l.price, kind: l.kind, name, also: [] });
    }
    return out;
  };
  const allUp = side(1), allDown = side(-1);
  return { up: allUp.slice(0, LADDER_MAX), down: allDown.slice(0, LADDER_MAX), allUp, allDown };
}

const levelOf = (levels: ReadonlyArray<PlanLevelIn>, kind: string) => levels.find((l) => l.kind === kind && fin(l.price))?.price ?? null;

/** The next rung strictly past `price` in the ordered set (further from the spot), more than the merge distance away. */
function nextPast(rungs: readonly PlanRung[], price: number, dir: 1 | -1, same: number): PlanRung | null {
  return rungs.find((r) => (r.price - price) * dir > same) ?? null;
}

const SOURCE_WORDS: Record<string, string> = {
  "0dte-straddle": "option-priced: today's at-the-money straddle",
  "implied-atm": "option-priced: the expiry's at-the-money implied volatility",
  "vix-scaled": "an estimate from the VIX, not option-priced",
};

/** The plan from its inputs. Pure. */
export function buildGamePlan(i: GamePlanInputs): GamePlan {
  const m = i.model;
  const window = planWindow(i.view, i.nowMs, m?.targetIso ?? null);
  const base: GamePlan = {
    version: GAME_PLAN_RULES_VERSION, view: i.view, window, state: "not_read", missing: [], readAtMs: m?.asOfMs ?? null, nowMs: i.nowMs,
    spot: m?.spot ?? null, priorClose: i.priorClose, vix: m?.vix ?? null, hold: null, pricedMove: null, bands: null, bandsWhy: null,
    ceiling: null, floor: null, ladders: { up: [], down: [] },
    expiry: { iso: null, putWall: null, callWall: null, maxPain: null, wallsWhy: null, maxPainWhy: null, wallsAtMs: null, maxPainAtMs: null },
    dealer: { sign: null, atMs: null, expiry: null, why: "not read" }, timing: i.view === "weekly" ? i.timing : null, levelsFrom: m?.levelsFrom ?? null,
    ...(m && m.levelsAtMs !== undefined ? { levelsAtMs: m.levelsAtMs, chainAsOfMs: m.chainAsOfMs } : {}),
    notReadWhy: null, staleWeek: null,
  };
  if (!m || !fin(m.spot) || !(m.spot > 0)) return { ...base, notReadWhy: i.modelReason ?? "the view was not built" };
  const spot = m.spot;
  const all: PlanLevelIn[] = [...m.levels, ...i.fractal.levels];
  const lad = planLadders(all, spot, planLevelSource(m.levelsFrom));
  const W = planWallNames(m);
  const same = LADDER_SAME_SHARE * spot;
  const missing: GamePlan["missing"] = [];

  // Hold line: the turning point, else the view's pivot.
  const tp = levelOf(m.levels, "zeroGamma");
  const pivot = i.fractal.levels.find((l) => /^pivot:[a-z]+:p$/.test(l.kind))?.price ?? null;
  let hold: GamePlan["hold"] = null;
  if (tp != null) {
    const r = i.record.state === "ok" && i.record.turningPoint && i.record.turningPoint.touches > 0 ? i.record.turningPoint : null;
    hold = {
      price: tp, kind: "turning point", from: m.levelsFrom ?? "the model",
      record: r ? { held: r.held, of: r.touches, broke: r.broke } : null,
      recordWhy: r ? "the option-level record (the 0DTE morning map's turning point, first touch each session)" : i.record.reason ?? "no record of this level",
    };
  } else if (pivot != null) {
    hold = { price: pivot, kind: "pivot", from: "the prior period's high, low and close averaged (no turning point in this view)", record: null, recordWhy: "no record of the pivot as a hold line" };
  } else missing.push({ part: "hold line", why: "neither a turning point nor a pivot was read for this view" });

  // Priced move and the two bands.
  const pm = m.pricedMove && fin(m.pricedMove.hi) && fin(m.pricedMove.lo) && m.pricedMove.hi > m.pricedMove.lo ? m.pricedMove : null;
  const pricedMove = pm ? { lo: pm.lo, hi: pm.hi, byIso: window.endIso, source: pm.source, optionPriced: pm.source === "0dte-straddle" || pm.source === "implied-atm" } : null;
  if (!pricedMove) missing.push({ part: "priced move", why: "the view has no priced move" });
  const ob = oddsBands(m.cdf, m.oddsSource);
  if (!ob.bands) missing.push({ part: "odds bands", why: ob.why ?? "not read" });

  // Ceiling and floor, with the next level past each.
  const cw = levelOf(m.levels, "callWall"), pw = levelOf(m.levels, "putWall");
  const ceiling = cw != null ? { price: cw, next: nextPast(lad.allUp, cw, 1, same) } : null;
  const floor = pw != null ? { price: pw, next: nextPast(lad.allDown, pw, -1, same) } : null;
  if (!ceiling) missing.push({ part: W.up.toLowerCase(), why: `the view names no ${W.up.toLowerCase()}` });
  if (!floor) missing.push({ part: W.down.toLowerCase(), why: `the view names no ${W.down.toLowerCase()}` });
  if (i.fractal.reason) missing.push({ part: "pivots and recent highs and lows", why: i.fractal.reason });

  // Expiry line and dealer line.
  const h = i.heat;
  if (h.state !== "ok") missing.push({ part: `${EXPIRY_WORDS.above} and ${EXPIRY_WORDS.below}`, why: h.reason ?? "Heatseeker's map was not read" });
  if (i.maxPain.state !== "ok") missing.push({ part: EXPIRY_WORDS.pain, why: i.maxPain.reason ?? "Outlook's read was not available" });
  const expiry = {
    iso: h.expiry ?? i.maxPain.expiry ?? pm?.expiry ?? null,
    putWall: h.state === "ok" ? h.putWall : null, callWall: h.state === "ok" ? h.callWall : null,
    maxPain: i.maxPain.state === "ok" ? i.maxPain.value : null,
    wallsWhy: h.state === "ok" ? null : h.reason ?? "not read", maxPainWhy: i.maxPain.state === "ok" ? null : i.maxPain.reason ?? "not read",
    wallsAtMs: h.readAtMs, maxPainAtMs: i.maxPain.readAtMs,
  };
  // One set, one side: when the view's own side was read from the Signals map of this same expiry, the plan says that
  // read and does not count the expiry a second time. Another expiry is another set, and the line names it.
  const side = m.side && m.side.expiry === h.expiry ? m.side : null;
  const dealer: GamePlan["dealer"] = side
    ? { sign: side.sign, atMs: side.readAtMs, expiry: side.expiry, why: side.sign == null ? "the Signals map does not say which side the price is on" : null, from: "map" }
    : h.state === "ok"
    ? { sign: h.sign, atMs: h.readAtMs, expiry: h.expiry, why: h.sign == null ? "no material dealer gamma at the price on Heatseeker's map" : null }
    : { sign: null, atMs: null, expiry: h.expiry, why: h.reason ?? "Heatseeker's map was not read" };

  // The state: one of the honest data states, worst first.
  const closedNow = !isRegularSessionOpen(i.nowMs);
  const oldParts = [h.state === "ok" && h.readAtMs != null && fin(m.asOfMs) ? Math.abs(h.readAtMs - m.asOfMs) > PART_STALE_MS : false];
  let state: GamePlanState = "ok";
  if (m.stale || (m.chainStale && !closedNow) || h.stale) state = "stale";
  else if (m.session === "last-close") state = "closed";
  else if (m.chainLastSession || closedNow) state = "last_session";
  else if (missing.length || oldParts.some(Boolean)) state = "partial";
  // Friday after the close to midnight, and a holiday Friday: next week's title over the ended week's model. Nothing
  // of the ended week is shown (the same rule as the week board's).
  const staleWeek = staleWeekOf(window, m.targetIso);
  if (staleWeek) {
    const why = staleWeekWhy(staleWeek);
    return {
      ...base, state, missing: [{ part: "the week's levels, odds and priced move", why }], spot, staleWeek, bandsWhy: why,
      dealer: { sign: null, atMs: null, expiry: null, why }, expiry: { ...base.expiry, wallsWhy: why, maxPainWhy: why },
    };
  }
  // "partial" is said beside the other states too (as a second chip) when parts are missing.
  return {
    ...base, state, missing, spot, hold, pricedMove, bands: ob.bands, bandsWhy: ob.why, ceiling, floor,
    ladders: { up: lad.up, down: lad.down }, expiry, dealer,
    today: i.view === "daily" ? null : m.today ?? null,
  };
}

// ── The card's words ────────────────────────────────────────────────────────

export interface GamePlanFace {
  title: string;
  sub: string;
  chips: string[];
  /** tone: the share card's colours (owner review R-M11): "call" for the ceiling, "put" for the floor, "hold" white. */
  tiles: Array<{ name: string; value: string; note: string | null; tone?: "call" | "put" | "hold" }>;
  /** The expiry line in coloured parts (the put wall amber, the call wall blue, max pain violet); its text is `expiry`. */
  expiryParts?: Array<{ t: string; tone?: "call" | "put" | "pain" }> | null;
  move: string | null;
  odds: string | null;
  expiry: string | null;
  dealer: string;
  notRead: string | null;
  /** The tiles' sets, one chip each (shared/modelLevelWords.ts): two when the map names only some of the three. */
  sets?: LevelSetGroup[];
}
/**
 * The card's second measured part: the ladders, and one expiry's levels under their own set chip. The expiry line is
 * another set than the tiles (one expiry, not the view's), so it stands apart from them (owner review R-M8, R-W15).
 */
export interface LadderPart { up: string | null; down: string | null; timing: string | null; expiry?: string | null; expirySet?: SetRef | null }

/** The levels' set in two words or fewer, from where they come (server/gamePlan.ts levelsFromWords). */
export function levelSetWord(from: string | null | undefined): string | null {
  const f = String(from ?? "");
  if (/opening re-read/.test(f)) return "re-read";
  // The Signals map is the Session or Week set: the chip beside the tiles says so.
  if (/Signals map/.test(f)) return null;
  if (/model's own count/.test(f)) return "model";
  return null;
}

/** "read 1:29 AM ET", or "read Dec 11, 4:15 PM ET" when not today. */
export function readWhen(ms: number | null, nowMs: number, verb = "read"): string {
  if (ms == null || !fin(ms)) return "read time not stated";
  const t = etTimeLabel(ms);
  const lead = verb ? `${verb} ` : "";
  return etDate(ms) === etDate(nowMs) ? `${lead}${t}` : `${lead}${md(etDate(ms))}, ${t}`;
}

const STATE_CHIP: Record<GamePlanState, string | null> = { ok: null, partial: "partial", last_session: "last session", closed: "closed", stale: "stale", not_read: "not read" };

/** A board row's side: the plan's, when the plan read it from the Signals map of that expiry, with that map's time; else Heatseeker's. */
export function rowSide(p: Pick<GamePlan, "dealer">, iso: string, heatSign: 1 | -1 | null): { sign: 1 | -1 | null; signMap?: { atMs: number | null } } {
  return p.dealer.from === "map" && p.dealer.expiry === iso ? { sign: p.dealer.sign, signMap: { atMs: p.dealer.atMs } } : { sign: heatSign };
}
/** The Game plan's own dealer line: the one expiry it counts, by name, so it is not read as the view's every expiry. */
export function planDealerLine(d: GamePlan["dealer"]): string {
  if (d.sign == null || !d.expiry) return dealerFace(d.sign);
  return `${fullDate(d.expiry)} expiry, ${d.sign === -1 ? "short gamma: moves tend faster" : "long gamma: moves tend slower"}`;
}
export function dealerFace(sign: 1 | -1 | null): string {
  if (sign === -1) return "Short gamma: moves tend to speed up";
  if (sign === 1) return "Long gamma: moves tend to slow";
  return "Dealer gamma unknown";
}

/**
 * The Hold tile's note: two parts at most, so it never takes a third line in the 390 px tile (review of #382: "turning
 * point · above price · above ceiling" did, and moved the page by where the hold line sat). One place word: "below floor"
 * or "above ceiling" where it applies, else its side of the price. Beside a 0DTE value the kind gives way. Details say
 * the kind, the side, the place and the 0DTE value in full.
 */
export function holdNote(kind: string, side: "above" | "below" | null, place: "below floor" | "above ceiling" | null, tie: string | null, names: { up: string; down: string } = { up: levelCalcName("net-calming-above"), down: levelCalcName("net-calming-below") }): string {
  const where = (place === "below floor" ? `below ${names.down.toLowerCase()}` : place ? `above ${names.up.toLowerCase()}` : null) ?? (side ? `${side} price` : null);
  return (tie ? [where ?? kind, tie] : [kind, where]).filter(Boolean).join(" · ");
}
/**
 * Where the hold line sits against the ceiling and floor (review of #382: on the 0DTE and 3 Months views the hold line
 * 7,318 sat under the floor 7,321). The hold line is the view's turning point (dealer gamma's zero line) and the floor is
 * its put wall, two different reads of the chain, so a turning point under the put wall is real, not an error: it is
 * labelled, never moved. Null when it sits between them or a part is missing.
 */
export function holdPlace(p: Pick<GamePlan, "hold" | "ceiling" | "floor">): "below floor" | "above ceiling" | null {
  if (!p.hold) return null;
  if (p.floor && p.hold.price < p.floor.price) return "below floor";
  if (p.ceiling && p.hold.price > p.ceiling.price) return "above ceiling";
  return null;
}

/** Where the hold line sits against the plan's price: "above" or "below" (null at the price, within 10 points). */
export function holdSide(p: Pick<GamePlan, "hold" | "spot">): "above" | "below" | null {
  if (!p.hold || p.spot == null || !fin(p.spot)) return null;
  if (Math.abs(p.hold.price - p.spot) < TOUCH_AWAY_PTS) return null;
  return p.hold.price > p.spot ? "above" : "below";
}

/**
 * The face with Details closed: at most FACE_WORD_BUDGET words in every state (tested). A part not read says so on
 * its own line, so the state chip names only the read's state (live, last session, closed, stale, partial).
 */
export function gamePlanFace(p: GamePlan): GamePlanFace {
  // "week of" is dropped on the face: the dates say it is a week (Details keep the full label).
  const title = `Game plan · ${p.window.label.replace(/^week of /, "")}`;
  if (p.state === "not_read") {
    return { title, sub: readWhen(p.readAtMs, p.nowMs), chips: ["not read"], tiles: [], move: null, odds: null, expiry: null, dealer: dealerFace(null), notRead: `Not read: ${shortWhy(p.notReadWhy)}` };
  }
  // Beside a "last session", "closed" or "stale" chip the read time needs no "read".
  const chip = STATE_CHIP[p.state];
  if (p.staleWeek) {
    const c = chip && chip !== "partial" ? [chip] : [];
    return { title, sub: readWhen(p.readAtMs, p.nowMs, c.length ? "" : "read"), chips: c, tiles: [], move: null, odds: null, expiry: null, dealer: dealerFace(null), notRead: `Not read: ${staleWeekWhy(p.staleWeek)}` };
  }
  // The levels' set and read time beside them (owner review R-S2, R-M8): the same level on another tab may be another
  // read ("re-read 10:00 AM ET", "live map 3:10 PM ET"). The model's own count is shown on no other tab: "read".
  const set = levelSetWord(p.levelsFrom);
  const sub = [
    p.priorClose ? `Prior close ${px(p.priorClose.price)}` : null,
    p.vix != null ? `VIX ${p.vix.toFixed(2)}` : null,
    // Named sets read their time from here; the chip beside the tiles names the set, so a live read needs no word of its own.
    readWhen(p.readAtMs, p.nowMs, set === "re-read" ? set : ""),
  ].filter(Boolean).join(" · ");
  const chips = chip ? [chip] : [];
  const tiles: GamePlanFace["tiles"] = [];
  // Week, Month and 3M: each level beside the 0DTE view's own (R-M11), so the two sets read side by side; when the
  // 0DTE read is missing the tile says so (review of #382: it showed nothing).
  const t0 = p.view !== "daily" ? p.today ?? null : null;
  // With no 0DTE read at all the hold tile says "0DTE not read" once for the three (the face's 40-word budget); one
  // value missing from a read says "0DTE not read" on its own tile.
  const n0 = planWallNames({ levelsFrom: t0?.from ?? null }), nHere = planWallNames(p);
  // The 0DTE level is named where its calculation is another one: a "Call wall" tile says "0DTE ceiling 7,350".
  const tie = (v: number | null | undefined, lead = false, side: "up" | "down" | null = null) => (p.view === "daily" ? null : t0 && v != null && fin(v) ? `0DTE ${side && t0.from && n0[side] !== nHere[side] ? `${n0[side].toLowerCase()} ` : ""}${px(v)}` : t0 || lead ? "0DTE not read" : null);
  if (p.hold) {
    const side = holdSide(p);
    const place = holdPlace(p);
    tiles.push({ name: "Hold", value: px(p.hold.price), note: holdNote(p.hold.kind, side, place, tie(t0?.hold, true), planWallNames(p)), tone: "hold" });
    // Its record ("held 7 of 12") is behind Details (owner review R-X3: record lines go behind Details).
  } else tiles.push({ name: "Hold", value: "none", note: tie(t0?.hold, true), tone: "hold" });
  // "not in plan", never a bare "none": the model chart beside it still labels the chain's two walls
  // (owner, 2026-12-13: "Floor none" read against "FLOOR 7,321"). The plan names one only when its rule picks one.
  const W = planWallNames(p);
  tiles.push({ name: W.up, value: p.ceiling ? px(p.ceiling.price) : "not in plan", note: tie(t0?.ceiling, false, "up"), tone: "call" });
  tiles.push({ name: W.down, value: p.floor ? px(p.floor.price) : "not in plan", note: tie(t0?.floor, false, "down"), tone: "put" });
  // The move runs to the window's end, which the title already dates (Details give the date again).
  const move = p.pricedMove ? `Priced move: ${px(p.pricedMove.lo)}–${px(p.pricedMove.hi)}${p.pricedMove.optionPriced ? "" : " (VIX estimate)"}` : "Priced move not read";
  const odds = p.bands
    ? `Option-priced odds: ${Math.round(p.bands.inner.coverage * 100)}% ${px(p.bands.inner.lo)}–${px(p.bands.inner.hi)} · ${Math.round(p.bands.outer.coverage * 100)}% ${px(p.bands.outer.lo)}–${px(p.bands.outer.hi)}`
    : "Odds not read";
  const e = p.expiry;
  const walls = e.putWall != null || e.callWall != null;
  const expiry = walls
    ? [`${EXPIRY_NAMES.below} ${e.putWall != null ? px(e.putWall) : "none"}`, `${EXPIRY_WORDS.above} ${e.callWall != null ? px(e.callWall) : "none"}`, ...(e.maxPain != null ? [`${EXPIRY_WORDS.pain} ${px(e.maxPain)}`] : [])].join(" · ")
    : e.maxPain != null ? `${EXPIRY_NAMES.pain} ${px(e.maxPain)} · map not read` : "Expiry map not read";
  const expiryParts: GamePlanFace["expiryParts"] = walls
    ? [{ t: `${EXPIRY_NAMES.below} ` }, { t: e.putWall != null ? px(e.putWall) : "none", tone: "put" }, { t: ` · ${EXPIRY_WORDS.above} ` }, { t: e.callWall != null ? px(e.callWall) : "none", tone: "call" },
      ...(e.maxPain != null ? [{ t: ` · ${EXPIRY_WORDS.pain} ` }, { t: px(e.maxPain), tone: "pain" as const }] : [])]
    : null;
  return { title, sub, chips, tiles, move, odds, expiry, expiryParts, dealer: planDealerLine(p.dealer), notRead: null,
    sets: planSetGroups(p) };
}

/** The ladders part, measured on its own (LADDER_WORD_BUDGET), with the timing line when it passed. */
export function ladderPart(p: GamePlan): LadderPart {
  if (p.state === "not_read" || p.staleWeek) return { up: null, down: null, timing: null };
  const row = (rs: PlanRung[]) => (rs.length ? rs.map((r) => px(r.price)).join(" → ") : null);
  const up = row(p.ladders.up), down = row(p.ladders.down);
  const e = p.expiry, walls = e.putWall != null || e.callWall != null;
  return { up: up ? `Up ${up}` : "Up: none read", down: down ? `Down ${down}` : "Down: none read", timing: p.timing?.show ? p.timing.face : null,
    expiry: gamePlanFace(p).expiry,
    expirySet: walls || e.maxPain != null ? { set: "expiryMap", takenAtMs: walls ? e.wallsAtMs : e.maxPainAtMs } : null };
}

function shortWhy(w: string | null): string {
  const s = String(w ?? "the view was not built").replace(/\s+/g, " ").trim();
  const first = s.split(/[.;:]/)[0];
  return first.split(" ").slice(0, 8).join(" ");
}

/** Every face string, in reading order (the word budget and the banned-word check read this). */
export function faceText(f: GamePlanFace): string {
  return [f.title, f.sub, ...f.chips, ...f.tiles.flatMap((t) => [t.name, t.value, t.note ?? ""]), f.notRead ?? "", f.move ?? "", f.odds ?? "", setGroupsText(f.sets), f.notRead ? "" : f.dealer].filter(Boolean).join(" ");
}
export function ladderText(l: LadderPart): string {
  return [l.up, l.down, l.expiry, l.expirySet ? levelSetLabel(l.expirySet.set) : null, l.timing].filter(Boolean).join(" ");
}

const rungLine = (r: PlanRung) => `${px(r.price)} ${r.name}${r.also.length ? ` (also ${r.also.join(", ")})` : ""}`;
const when = (ms: number | null, nowMs: number) => (ms == null ? "read time not stated" : readWhen(ms, nowMs));

/** The card's Details, in plain sentences (also the Copy for AI details). */
export function gamePlanDetails(p: GamePlan): string[] {
  const out: string[] = [];
  const view = PLAN_VIEW_NAME[p.view];
  out.push(`SPX ${p.view === "daily" ? `session of ${p.window.label}` : p.window.label}${p.priorClose ? ` · prior close ${px(p.priorClose.price)} (${fullDate(p.priorClose.date)})` : ""}${p.vix != null ? ` · VIX ${p.vix.toFixed(2)}` : ""} · ${when(p.readAtMs, p.nowMs)}. Laid out like an outside weekly plan from the Models tab's own ${view} numbers; nothing here is new math.`);
  if (p.state === "not_read") { out.push(`Not read: ${p.notReadWhy ?? "the view was not built"}.`); return out; }
  if (p.staleWeek) {
    out.push(`Not read: ${staleWeekWhy(p.staleWeek)}. The plan is titled for the week ahead, and the Week view moves to it at midnight Eastern after the week's last session; until then its levels, ladders, priced move, odds and dealer line belong to the week that ended, so none is shown here.`);
    out.push(`Rules version ${p.version} (shared/gamePlanRules.ts).`);
    return out;
  }
  out.push(stateLine(p));
  if (p.missing.length) out.push(`Parts not read: ${p.missing.map((x) => `${x.part} (${x.why})`).join("; ")}.`);
  // Which set the levels are and when they were read (owner review R-S2, R-M8): the same name on another tab can be
  // another read of the same chain.
  out.push(`Levels from ${p.levelsFrom ?? "a source not stated"}, ${when(p.readAtMs, p.nowMs)}. Another tab's level of the same name may be another read time; compare the times.`);
  if (p.view !== "daily") out.push(p.today
    ? `The 0DTE view's own levels beside these (its nearest expiry, ${when(p.today.asOfMs, p.nowMs)}): ${planWallNames({ levelsFrom: p.today.from ?? null }).up.toLowerCase()} ${p.today.ceiling != null ? px(p.today.ceiling) : "not read"}, ${planWallNames({ levelsFrom: p.today.from ?? null }).down.toLowerCase()} ${p.today.floor != null ? px(p.today.floor) : "not read"}, turning point ${p.today.hold != null ? px(p.today.hold) : "not read"}. The ${view} levels come from the ${view} view's expiries; the two sets differ by design.`
    : "The 0DTE view's own levels were not read for this card.");
  if (p.hold) {
    out.push(`Hold line: ${p.hold.kind} ${px(p.hold.price)}, from ${p.hold.from}. ${p.hold.record
      ? `Record: reached ${p.hold.record.of} times, held ${p.hold.record.held}, broke ${p.hold.record.broke} (${p.hold.recordWhy}; a count of what happened, not a forecast).`
      : `No record shown: ${p.hold.recordWhy}.`}`);
  }
  if (p.hold) {
    const side = holdSide(p);
    out.push(side === "above"
      ? `The hold line sits above the price (${px(p.spot as number)}): "held" means no daily close above it by more than 0.2% of the level in the window, so the price stayed under it; a close above it loses it. A line above the price is a lid, not a floor.`
      : side === "below"
        ? `The hold line sits below the price (${px(p.spot as number)}): "held" means no daily close below it by more than 0.2% of the level in the window; a close below it loses it.`
        : `The hold line sits at the price (within ${TOUCH_AWAY_PTS} points), so "held" is not graded for this plan.`);
    const place = holdPlace(p);
    const W = planWallNames(p);
    if (place) {
      const low = place === "below floor", at = low ? p.floor!.price : p.ceiling!.price, word = (low ? W.down : W.up).toLowerCase();
      out.push(`The hold line (${px(p.hold.price)}) sits ${low ? "below" : "above"} the ${word} (${px(at)}): the hold line is the view's turning point, where dealer gamma changes sign, and the ${word} is one strike, two different reads of the same chain. Shown as read, not moved.`);
    }
  }
  if (p.pricedMove) out.push(`Priced move ${p.view === "daily" ? "to the close" : `by ${fullDate(p.pricedMove.byIso)}`}: ${px(p.pricedMove.lo)} to ${px(p.pricedMove.hi)}, the price now plus and minus one standard deviation of this view's close (${SOURCE_WORDS[p.pricedMove.source ?? ""] ?? "source not stated"}). Not a forecast of the high or the low.`);
  if (p.bands) out.push(`Odds bands, option-priced (risk-neutral, not a forecast): ${Math.round(p.bands.inner.coverage * 100)}% of the distribution of the close between ${px(p.bands.inner.lo)} and ${px(p.bands.inner.hi)}, ${Math.round(p.bands.outer.coverage * 100)}% between ${px(p.bands.outer.lo)} and ${px(p.bands.outer.hi)}; both read off the same option-implied grid (${p.bands.gridPoints} points${p.bands.expiry ? `, expiry ${fullDate(p.bands.expiry)}` : ""}) the view's odds come from.`);
  else out.push(`Odds bands not read: ${p.bandsWhy}.`);
  const nextWords = (x: { price: number; next: PlanRung | null } | null, word: string, dir: string) => x
    ? `${word} ${px(x.price)}; next level ${dir} ${x.next ? `${px(x.next.price)} (${x.next.name})` : "none read"}.`
    : `${word}: none named for this view.`;
  const names = planWallNames(p);
  out.push(`${nextWords(p.ceiling, names.up, "up")} ${nextWords(p.floor, names.down, "down")} No line says how often a close past either has gone on to the next level: the level record counts only held and broke within 30 minutes of the first touch.`);
  out.push(p.ladders.up.length ? `Ladder up, nearest first: ${p.ladders.up.map(rungLine).join("; ")}.` : "Ladder up: no level above the price read.");
  out.push(p.ladders.down.length ? `Ladder down, nearest first: ${p.ladders.down.map(rungLine).join("; ")}.` : "Ladder down: no level below the price read.");
  const e = p.expiry;
  out.push(`The sets on this card. The tiles: ${planSetGroups(p).map((g) => `${g.names.join(", ")}: ${levelSetChip(g.set, g.takenAtMs)}`).join("; ")}. The ${EXPIRY_WORDS.below} and ${EXPIRY_WORDS.above}: ${levelSetChip("expiryMap", e.wallsAtMs)}, Heatseeker's map. The ${EXPIRY_WORDS.pain}: ${levelSetChip("expiryMap", e.maxPainAtMs)}, Outlook's read. The ${EXPIRY_WORDS.below} is the opposite kind of level to a floor. Different measures, so they can differ; none is adjusted to match another.`);
  out.push(`Expiry ${e.iso ? fullDate(e.iso) : "not read"}: ${EXPIRY_WORDS.below} ${e.putWall != null ? px(e.putWall) : "n/a"} and ${EXPIRY_WORDS.above} ${e.callWall != null ? px(e.callWall) : "n/a"} on Heatseeker's map of that expiry (${e.wallsWhy ? `not read: ${e.wallsWhy}` : when(e.wallsAtMs, p.nowMs)}); ${EXPIRY_WORDS.pain} ${e.maxPain != null ? px(e.maxPain) : "n/a"} from Outlook's open interest read (${e.maxPainWhy ? `not read: ${e.maxPainWhy}` : when(e.maxPainAtMs, p.nowMs)}).`);
  out.push(p.dealer.sign === -1
    ? `Dealers short gamma on ${p.dealer.from === "map" ? "the Signals" : "Heatseeker's"} map of ${p.dealer.expiry ? fullDate(p.dealer.expiry) : "the view's expiry"} (${when(p.dealer.atMs, p.nowMs)}): hedging tends to speed moves both ways, so the hold line may matter more. A model convention (calls dealer-long, puts dealer-short), not observed positions.`
    : p.dealer.sign === 1
      ? `Dealers long gamma on ${p.dealer.from === "map" ? "the Signals" : "Heatseeker's"} map of ${p.dealer.expiry ? fullDate(p.dealer.expiry) : "the view's expiry"} (${when(p.dealer.atMs, p.nowMs)}): hedging tends to damp moves. A model convention (calls dealer-long, puts dealer-short), not observed positions.`
      : `Dealer gamma unknown: ${p.dealer.why ?? "not read"}.`);
  if (p.view === "weekly") out.push(p.timing ? p.timing.detail : "Day-of-week timing: not read yet.");
  out.push("No conditional close (\"close X if the hold line holds\"): no tested rule for it exists, so none is built.");
  out.push(`Rules version ${p.version} (shared/gamePlanRules.ts).`);
  return out;
}

function stateLine(p: GamePlan): string {
  switch (p.state) {
    case "ok": return "State: live, every part read.";
    case "partial": return "State: partial; the parts below were not read.";
    case "last_session": return "State: market closed; built on the last session's settled option chain, as the window's plan is.";
    case "closed": return "State: closed; the copy built after the last close is shown because a live build failed.";
    case "stale": return "State: stale; a stored build or an old chain is shown because the live read failed or is old.";
    default: return "State: not read.";
  }
}

/** The plan's Copy for AI block (the card's context; the details are gamePlanDetails). */
export function gamePlanAi(p: GamePlan) {
  const f = gamePlanFace(p), l = ladderPart(p);
  return {
    title: `Game plan (${PLAN_VIEW_NAME[p.view]})`,
    order: 2,
    read: [faceText(f), ladderText(l)].filter(Boolean).join(" · "),
    states: [p.state.replace(/_/g, " "), ...p.missing.map((x) => `${x.part} not read`)],
    figures: [
      ...(p.hold ? [{ label: `Hold line (${p.hold.kind})`, value: px(p.hold.price), ...(p.hold.record ? { n: p.hold.record.of, tag: `held ${p.hold.record.held}` } : {}) }] : []),
      ...(p.pricedMove ? [{ label: "Priced move", value: `${px(p.pricedMove.lo)} to ${px(p.pricedMove.hi)}`, tag: p.pricedMove.optionPriced ? "option-priced" : "VIX estimate" }] : []),
      ...(p.bands ? [
        { label: "Central 50% of the close", value: `${px(p.bands.inner.lo)} to ${px(p.bands.inner.hi)}`, tag: "option-priced" },
        { label: "Central 80% of the close", value: `${px(p.bands.outer.lo)} to ${px(p.bands.outer.hi)}`, tag: "option-priced" },
      ] : []),
      ...(p.ceiling ? [{ label: planWallNames(p).up, value: px(p.ceiling.price) }] : []),
      ...(p.floor ? [{ label: planWallNames(p).down, value: px(p.floor.price) }] : []),
    ],
    rules: GAME_PLAN_RULES.map((r) => r.text),
  };
}

/** Every string the card can show or copy (for the banned-word check). */
export function gamePlanStrings(p: GamePlan): string[] {
  const f = gamePlanFace(p), l = ladderPart(p), ai = gamePlanAi(p);
  return [faceText(f), ladderText(l), ...gamePlanDetails(p), ai.title, ai.read, ...ai.states, ...ai.figures.map((x) => `${x.label} ${x.value} ${(x as any).tag ?? ""}`), ...ai.rules];
}

/** The first banned word in any of the strings, or null. */
export function bannedWordIn(strings: readonly string[]): { word: string; text: string } | null {
  for (const s of strings) { const m = BANNED_WORDS_RE.exec(s); if (m) return { word: m[1], text: s }; }
  return null;
}

/** Weekday words used by the timing line ("Mon"). */
export const WEEKDAY_SHORT = DOW;
