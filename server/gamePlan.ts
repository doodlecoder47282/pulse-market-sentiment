// server/gamePlan.ts
//
// The Game plan card (shared/gamePlan.ts), the plan scorecard (shared/planGrading.ts, shared/planScorecard.ts) and
// the outside plans he pastes (shared/planParser.ts), owner, Sunday, December 13, 2026. This gathers the inputs from
// what the Models tab already computes, keeps the plans (server/gamePlanStore.ts), saves ours at the start of each
// window, and grades every plan once its window has closed:
//   - /api/models (in-process): the view's levels, priced move, CDF grid, VIX, chain state
//   - the opening re-read (0DTE): its ceiling, floor and turning point while it is in charge, as the tab shows them
//   - /api/models/fractal's daily bars and areas through shared/fractalLevels.ts: pivots, recent highs and lows, areas
//   - the option-level record (0DTE morning map): the turning point's held and broke counts
//   - /api/heatseeker for the view's expiry (in-process): call wall, put wall, net dealer gamma sign
//   - /api/chain-audit, Outlook's read (in-process): that expiry's max pain
//   - the day-of-week timing test (server/dowTiming.ts), Week only
// Schwab is the only source. Each part fails on its own and says why; nothing is filled in. Read-only toward the
// market: no order, no message.

import { heldBuild } from "./heldBuild";
import { etDate, etClock, isTradingDay, nextTradingDay, sessionCloseMs, sessionOpenMs, REGULAR_OPEN_MIN } from "../shared/exchangeCalendar";
import { editionFromEnv } from "../shared/edition";
import { buildGamePlan, planWindow, type GamePlan, type GamePlanInputs, type PlanLevelIn } from "../shared/gamePlan";
import { GAME_PLAN_RULES_VERSION, MINUTE_COVERAGE_MIN, PLAN_VIEWS, REBUILD_LATEST_MIN, SAVE_AFTER_CLOSE_MIN, SAVE_DAILY_LATEST_MIN, SAVE_DAILY_MIN, type PlanView } from "../shared/gamePlanRules";
import { gradePlan, NO_REBUILD_WHY, outcomeOf, rebuildDailySpec, specOfOurPlan, specOfOutsidePlan, type WindowBar, type WindowOutcome } from "../shared/planGrading";
import { buildScorecard, type ScoreWindowIn, type ScorecardView } from "../shared/planScorecard";
import { cleanSourceName, parsedHasContent, parseOutsidePlan, type OutsidePlanParsed } from "../shared/planParser";
import { memoryPlanStore, sqlitePlanStore, type PlanStore } from "./gamePlanStore";

const SYMBOL = "$SPX";
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const num = (x: unknown) => (fin(x) ? x : null);

// ── Inputs ──────────────────────────────────────────────────────────────────

export interface GamePlanDeps {
  models: () => Promise<{ data: any | null; reason: string | null }>;
  opening: () => Promise<any | null>;
  fractal: () => Promise<any | null>;
  record: () => Promise<any | null>;
  heat: (expiry: string | null) => Promise<{ data: any | null; reason: string | null }>;
  audit: () => Promise<{ data: any | null; reason: string | null }>;
  timing: () => Promise<{ show: boolean; face: string | null; detail: string } | null>;
}

async function defaultDeps(): Promise<GamePlanDeps> {
  const { callInternal } = await import("./internalApi");
  const call = async (p: string, timeoutMs: number) => {
    const r = await callInternal(p, { timeoutMs });
    if (r.ok && r.body) return { data: r.body, reason: null };
    return { data: null, reason: String(r.body?.message ?? r.body?.reason ?? r.error ?? `answered ${r.status}`).slice(0, 160) };
  };
  return {
    models: () => call("/api/models?symbol=^GSPC&experimental=1", 90_000),
    opening: async () => { try { return await (await import("./openingRead")).getOpeningView(); } catch { return null; } },
    fractal: async () => { try { return await (await import("./modelFractal")).buildModelFractal("^GSPC"); } catch { return null; } },
    record: async () => { try { return await (await import("./optionLevelRecord")).getOptionLevelRecord(); } catch { return null; } },
    heat: (expiry) => call(`/api/heatseeker?symbol=${encodeURIComponent(SYMBOL)}${expiry ? `&expiry=${expiry}` : ""}`, 45_000),
    audit: () => call(`/api/chain-audit?symbol=${encodeURIComponent(SYMBOL)}&dte=60`, 60_000),
    timing: async () => { try { const m = await import("./dowTiming"); return m.timingLineNow(); } catch (e: any) { return { show: false, face: null, detail: `Day-of-week timing: not read (${String(e?.message ?? e).slice(0, 100)}).` }; } },
  };
}

/** Where the ceiling, floor and turning point come from, in words. */
export function levelsFromWords(ls: any, openingLine: string | null): string {
  if (openingLine) return `the 0DTE opening re-read (${openingLine.replace(/\.$/, "")})`;
  if (!ls || !Array.isArray(ls.shared) || !ls.shared.length) return "the model's own count over the view's expiries";
  const own = Array.isArray(ls.own) && ls.own.length ? `; ${ls.own.join(" and ")}: the model's own count` : "";
  return `the Signals map of ${ls.view === "week" ? "this week's" : "today's"} expiry${own}`;
}

/** The view's expiry: the one its odds and priced move are read from, else the window's last session. */
function viewExpiry(view: PlanView, h: any, endIso: string): string | null {
  if (view === "daily") return endIso;
  return h?.audit?.impliedDistribution?.expiry ?? h?.audit?.expectedMove?.expiry ?? h?.audit?.impliedCdfGrid?.expiry ?? endIso ?? null;
}

/**
 * The 0DTE view's own ceiling, floor and turning point (owner review, Sunday, December 20, 2026, R-M11), as the 0DTE
 * Game plan reads them (the opening re-read in charge, else the served levels), with their read time.
 */
async function todayLevels(d: any, opening: any): Promise<{ ceiling: number | null; floor: number | null; hold: number | null; asOfMs: number | null; from: string } | null> {
  if (!d || !Array.isArray(d.levels) || !fin(d.spot)) return null;
  let levels: Array<{ kind: string; price: number }> = d.levels.filter((l: any) => fin(l?.price) && typeof l?.kind === "string").map((l: any) => ({ kind: l.kind, price: l.price }));
  let asOfMs: number | null = fin(d.chainAsOfMs) ? d.chainAsOfMs : null, line: string | null = null;
  if (opening?.inCharge) {
    const { applyOpeningRead, openingSourceLine } = await import("../shared/openingRead");
    levels = applyOpeningRead(levels.map((l) => ({ ...l, label: l.kind })), opening, d.spot).map((l: any) => ({ kind: l.kind, price: l.price }));
    line = openingSourceLine(opening);
    asOfMs = fin(opening?.shown?.readAtMs) ? opening.shown.readAtMs : asOfMs;
  }
  const at = (k: string) => levels.find((l) => l.kind === k)?.price ?? null;
  const out = { ceiling: at("callWall"), floor: at("putWall"), hold: at("zeroGamma"), asOfMs, from: levelsFromWords(d.levelSource, line) };
  return out.ceiling == null && out.floor == null && out.hold == null ? null : out;
}

/** Gather the inputs for one view now. Every part that fails says why. */
export async function gatherInputs(view: PlanView, nowMs: number, deps: GamePlanDeps): Promise<GamePlanInputs> {
  const [mr, fr, rec, opening] = await Promise.all([
    deps.models().catch((e: any) => ({ data: null, reason: String(e?.message ?? e) })),
    deps.fractal().catch(() => null),
    view === "daily" ? deps.record().catch(() => null) : Promise.resolve(null),
    deps.opening().catch(() => null),
  ]);
  const h = mr.data?.horizons?.[view] ?? null;
  const modelReason = h ? null : mr.reason ?? (mr.data ? `the ${view} view was not built${Array.isArray(mr.data.warnings) && mr.data.warnings[0] ? ` (${String(mr.data.warnings[0]).slice(0, 120)})` : ""}` : "the models read failed");
  let levels: PlanLevelIn[] = Array.isArray(h?.levels) ? h.levels.filter((l: any) => fin(l?.price) && typeof l?.kind === "string").map((l: any) => ({ kind: l.kind, price: l.price })) : [];
  let openingLine: string | null = null;
  if (h && view === "daily" && opening?.inCharge) {
    const { applyOpeningRead, openingSourceLine } = await import("../shared/openingRead");
    levels = applyOpeningRead(levels.map((l) => ({ ...l, label: l.kind })), opening, h.spot).map((l: any) => ({ kind: l.kind, price: l.price }));
    openingLine = openingSourceLine(opening);
  }
  const a = h?.audit ?? null;
  const st = a?.scenarioTargets;
  const em = a?.expectedMove ?? null;
  const model: GamePlanInputs["model"] = h && fin(h.spot) ? {
    spot: h.spot, asOfMs: fin(h.chainAsOfMs) ? h.chainAsOfMs : fin(a?.asOf) ? a.asOf * 1000 : nowMs, targetIso: h.targetIso ?? null,
    session: mr.data?.session === "last-close" ? "last-close" : "live", stale: mr.data?.stale === true, chainStale: h.chainStale === true, chainLastSession: h.chainLastSession === true,
    chainAsOfMs: num(h.chainAsOfMs), levels, vix: num(h.vol?.vix),
    pricedMove: st && fin(st.bull) && fin(st.bear) ? { hi: st.bull, lo: st.bear, oneSigma: num(st.horizonEM) ?? (st.bull - st.bear) / 2, source: em?.source ?? null, expiry: em?.expiry ?? null } : null,
    cdf: a?.impliedCdfGrid?.points?.length ? { expiry: a.impliedCdfGrid.expiry ?? null, points: a.impliedCdfGrid.points } : null,
    oddsSource: a?.scenarioProbSource ?? null,
    levelsFrom: levelsFromWords(h.levelSource, openingLine),
    levelsAtMs: openingLine && fin(opening?.shown?.readAtMs) ? opening!.shown!.readAtMs : num(h.levelSource?.readAtMs),
    today: view === "daily" ? null : await todayLevels(mr.data?.horizons?.daily ?? null, opening),
    side: h.sideSet?.from === "map" && typeof h.sideSet.expiry === "string"
      ? { sign: a?.gammaZone === "y+" ? 1 : a?.gammaZone === "y-" ? -1 : null, expiry: h.sideSet.expiry, readAtMs: num(h.levelSource?.readAtMs) } : null,
  } : null;
  const window = planWindow(view, nowMs, h?.targetIso ?? null);

  // The chart's own pivots, recent highs and lows and areas, and the prior close.
  const fractal: GamePlanInputs["fractal"] = { levels: [], notes: [], reason: null };
  let priorClose: GamePlanInputs["priorClose"] = null;
  if (fr && fr.daily?.state === "ok") {
    const { fractalLevels } = await import("../shared/fractalLevels");
    const got = fractalLevels(view, { daily: fr.daily.value ?? [], intraday: fr.intraday?.state === "ok" ? fr.intraday.value : [], nowMs, areas: fr.areas?.state === "ok" ? fr.areas.value : [] });
    fractal.levels = got.levels.map((l) => ({ kind: l.kind, price: l.price, ...(l.band ? { band: l.band } : {}) }));
    fractal.notes = got.notes;
    if (fr.areas?.state !== "ok") fractal.notes.push(`unusual-volume areas not read (${fr.areas?.reason ?? "no reason given"})`);
    const before = (fr.daily.value as any[]).filter((b) => b.date < window.startIso && fin(b.close)).sort((x, y) => (x.date < y.date ? -1 : 1));
    const last = before[before.length - 1];
    if (last) priorClose = { price: last.close, date: last.date };
  } else fractal.reason = `the daily bars were not read (${fr?.daily?.reason ?? "the chart's read failed"})`;

  // The option-level record (0DTE morning map's turning point).
  let record: GamePlanInputs["record"] = { state: "none", reason: view === "daily" ? "the record was not read" : `the option-level record grades the 0DTE morning map only, not the ${view === "weekly" ? "week's" : view === "monthly" ? "month's" : "3-month"} turning point`, turningPoint: null };
  if (view === "daily") {
    const row = rec?.state === "ok" ? rec.current?.record?.byLevel?.find((x: any) => x.key === "turning_point") : null;
    record = row ? { state: "ok", reason: null, turningPoint: { touches: Number(row.touches) || 0, held: Number(row.held) || 0, broke: Number(row.broke) || 0 } }
      : { state: "not_read", reason: rec?.reason ? `the option-level record is ${rec.reason}` : "the option-level record was not read", turningPoint: null };
    if (record.state === "ok" && opening?.inCharge) record = { ...record, reason: null };
  }

  // Heatseeker's map of the view's expiry, Outlook's max pain for it.
  const exp = viewExpiry(view, h, window.endIso);
  const [hr, ar, timing] = await Promise.all([
    deps.heat(exp).catch((e: any) => ({ data: null, reason: String(e?.message ?? e) })),
    deps.audit().catch((e: any) => ({ data: null, reason: String(e?.message ?? e) })),
    view === "weekly" ? deps.timing().catch(() => null) : Promise.resolve(null),
  ]);
  const t = hr.data?.totals;
  const heat: GamePlanInputs["heat"] = hr.data && hr.data.dataState !== "unavailable" && t
    ? { state: "ok", reason: null, expiry: hr.data.expiry ?? exp, callWall: num(t.callWall), putWall: num(t.putWall), sign: t.gexSignAtSpot === 1 || t.gexSignAtSpot === -1 ? t.gexSignAtSpot : null, readAtMs: num(hr.data.chainAsOfMs) ?? num(hr.data.asOf), stale: hr.data.chainStale === true && !hr.data.chainLastSession, lastSession: hr.data.chainLastSession === true }
    : { state: "not_read", reason: hr.reason ?? hr.data?.reason ?? "Heatseeker's map was not read", expiry: exp, callWall: null, putWall: null, sign: null, readAtMs: null, stale: false, lastSession: false };
  if (heat.state === "ok" && exp && heat.expiry !== exp) heat.reason = `Heatseeker mapped ${heat.expiry}, the nearest expiry it has to ${exp}`;
  const rows: any[] = ar.data?.audit?.expiries ?? [];
  const mpRow = rows.find((r) => r.expiry === (heat.expiry ?? exp));
  const maxPain: GamePlanInputs["maxPain"] = mpRow && fin(mpRow.maxPain) && mpRow.oi > 0
    ? { state: "ok", reason: null, expiry: mpRow.expiry, value: mpRow.maxPain, readAtMs: num(ar.data?.chainAsOfMs) ?? num(ar.data?.asOf) }
    : { state: "not_read", reason: ar.data ? `Outlook's read (expiries to 60 days) has no open interest for ${heat.expiry ?? exp ?? "the view's expiry"}` : ar.reason ?? "Outlook's read failed", expiry: heat.expiry ?? exp, value: null, readAtMs: null };

  return { view, nowMs, model, modelReason, priorClose, fractal, record, heat, maxPain, timing: view === "weekly" ? timing : null };
}

const PLAN_CACHE_MS = 60_000;
// Twice the slowest normal build (25 to 55 seconds): only a build that hangs is given up.
const PLAN_DEADLINE_MS = 120_000;
/** The held builds, with the plan's own rules: a plan that says "not read" is never held, so the next request asks again. */
export const heldPlans = (o: { clock?: () => number; deadlineMs?: number } = {}) =>
  heldBuild<PlanView, GamePlan>({ holdMs: PLAN_CACHE_MS, deadlineMs: PLAN_DEADLINE_MS, keep: (p) => p.state !== "not_read", ...o });
const planNow = heldPlans();

/** The view's Game plan now (held a minute from when its build finished, unless it was not read; one build at a time per view). */
export async function getGamePlan(view: PlanView, nowMs: number = Date.now(), depsIn?: GamePlanDeps): Promise<GamePlan> {
  if (depsIn) return buildGamePlan(await gatherInputs(view, nowMs, depsIn));
  const plan = await planNow(view, async () => buildGamePlan(await gatherInputs(view, nowMs, await defaultDeps())));
  return { ...plan, nowMs };
}

/** The demo edition's fixed examples (shared/gamePlanFixture.ts), so the card can be seen in every state at any hour. */
export async function getGamePlanFixture(view: PlanView, state: string, nowMs: number = Date.now()): Promise<GamePlan | null> {
  if (editionFromEnv() !== "demo") return null;
  const { GAME_PLAN_FIXTURE_STATES, gamePlanFixture } = await import("../shared/gamePlanFixture");
  if (!(GAME_PLAN_FIXTURE_STATES as readonly string[]).includes(state)) return null;
  return gamePlanFixture(view, state as (typeof GAME_PLAN_FIXTURE_STATES)[number], nowMs);
}

// ── The store ───────────────────────────────────────────────────────────────

let _store: PlanStore | null = null;
export async function planStore(): Promise<PlanStore> {
  if (_store) return _store;
  if (editionFromEnv() === "demo") _store = memoryPlanStore();
  else { const { sqlite } = await import("./storage"); _store = sqlitePlanStore(sqlite); }
  return _store;
}
/** Tests only. */
export function _setPlanStore(s: PlanStore | null): void { _store = s; }

// ── When our plan is saved ──────────────────────────────────────────────────

const closeMsOf = (iso: string) => sessionCloseMs(iso) ?? Number.POSITIVE_INFINITY;
const openMsOf = (iso: string) => sessionOpenMs(iso) ?? Number.POSITIVE_INFINITY;
const isoShift = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const thirdFriday = (iso: string) => { const first = `${iso.slice(0, 7)}-01`; const dow = new Date(`${first}T12:00:00Z`).getUTCDay(); return isoShift(first, ((5 - dow + 7) % 7) + 14); };
const lastTradingOnOrBefore = (iso: string) => { let d = iso; for (let i = 0; i < 10 && !isTradingDay(d); i++) d = isoShift(d, -1); return d; };
const mondayOfIso = (iso: string) => isoShift(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));

/**
 * Whether `view`'s save slot is open at `nowMs` (shared/gamePlanRules.ts): 0DTE 9:35 to 10:00 AM ET on a session day;
 * Week from Saturday until the week's first open; Month from 15 minutes after the monthly expiry's close until the next
 * open; 3M from 15 minutes after a calendar quarter's last close until the next open.
 */
export function saveSlotOpen(view: PlanView, nowMs: number): boolean {
  const today = etDate(nowMs);
  const min = etClock(nowMs).minutes;
  if (view === "daily") return isTradingDay(today) && min >= SAVE_DAILY_MIN && min < SAVE_DAILY_LATEST_MIN;
  // The next session yet to open, and the session before it.
  const next = isTradingDay(today) && nowMs < openMsOf(today) ? today : nextTradingDay(today);
  const prev = lastTradingOnOrBefore(isoShift(next, -1));
  if (!(nowMs >= closeMsOf(prev) + SAVE_AFTER_CLOSE_MIN * 60_000 && nowMs < openMsOf(next))) return false;
  if (view === "weekly") {
    // From Saturday (on Friday evening the Week view still prices the week just ended) to the week's first open,
    // including a holiday Monday (the week then opens Tuesday). A holiday Friday stays shut: the Week view still
    // prices the week just ended that day.
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    return mondayOfIso(next) !== mondayOfIso(prev) && (dow === 6 || dow === 0 || today === next || (!isTradingDay(today) && dow !== 5));
  }
  if (view === "monthly") return prev === lastTradingOnOrBefore(thirdFriday(prev));
  const q = (iso: string) => `${iso.slice(0, 4)}-${Math.floor((+iso.slice(5, 7) - 1) / 3)}`;
  return q(prev) !== q(next);
}

/** Save our plan for every view whose slot is open and whose window has none. Returns the windows saved. */
export async function saveDuePlans(nowMs: number, store: PlanStore, deps?: GamePlanDeps): Promise<string[]> {
  const saved: string[] = [];
  for (const view of PLAN_VIEWS) {
    if (!saveSlotOpen(view, nowMs)) continue;
    const plan = await getGamePlan(view, nowMs, deps);
    if (plan.state === "not_read") { console.log(`[game-plan] ${view} slot open, plan not read: ${plan.notReadWhy}`); continue; }
    if (store.ourPlan(view, plan.window.key)) continue;
    // Without a read move it is not saved as a forecast; the slot stays open, so the next pass tries again.
    if (!plan.pricedMove) { console.log(`[game-plan] ${view} slot open, plan not saved: its priced move was not read`); continue; }
    const ok = store.putOurs({ view, key: plan.window.key, startIso: plan.window.startIso, endIso: plan.window.endIso, label: plan.window.label, savedAtMs: nowMs, kind: "saved", plan, spec: specOfOurPlan(plan), note: plan.missing.length ? `parts not read at the save: ${plan.missing.map((m) => m.part).join(", ")}` : null, rulesVersion: GAME_PLAN_RULES_VERSION });
    if (ok) { saved.push(plan.window.key); console.log(`[game-plan] saved ${plan.window.key} (${plan.state})`); }
  }
  return saved;
}

// ── Grading ─────────────────────────────────────────────────────────────────

export interface GradeDeps {
  /** Schwab's daily $SPX bars (completed sessions). */
  dailyBars: () => Promise<WindowBar[]>;
  /** Stored 1-minute $SPX bars of one session (0DTE), or [] when none. */
  minuteBars: (dateEt: string) => Promise<Array<{ t: number; open: number; high: number; low: number; close: number }>>;
}

export async function defaultGradeDeps(): Promise<GradeDeps> {
  return {
    dailyBars: async () => {
      const { getPriceHistory } = await import("./schwab");
      const { settledEndDateMs } = await import("./dailyBarsSettled");
      const { dailyBarEtDate } = await import("../shared/macroCalendar");
      const ph = await getPriceHistory(SYMBOL, "year", 1, "daily", 1, false, { endDateMs: settledEndDateMs(Date.now()) });
      return (ph.candles ?? []).map((c: any) => ({ date: dailyBarEtDate(c.datetime, etDate), open: c.open, high: c.high, low: c.low, close: c.close }));
    },
    minuteBars: async (d) => {
      if (editionFromEnv() === "demo") return [];
      const { sqlite } = await import("./storage");
      const from = Date.parse(`${d}T00:00:00Z`), to = from + 2 * 86_400_000;
      return (sqlite.prepare(`SELECT t, o, h, l, c FROM index_minute_bars WHERE symbol = ? AND t >= ? AND t < ? ORDER BY t ASC`).all(SYMBOL, from, to) as any[])
        .filter((r) => etDate(r.t) === d).map((r) => ({ t: r.t, open: r.o, high: r.h, low: r.l, close: r.c }));
    },
  };
}

/** The sessions of a window, in order. */
export function sessionsIn(startIso: string, endIso: string): string[] {
  const out: string[] = [];
  let d = isTradingDay(startIso) ? startIso : nextTradingDay(startIso);
  for (let i = 0; i < 120 && d <= endIso; i++) { out.push(d); d = nextTradingDay(d); }
  return out;
}

/**
 * The window's outcome, once its last session has closed and every session's daily bar is in; else null. 0DTE: the
 * stored 1-minute bars from the minute after the save when they cover the rest of the session, else the day's bar
 * (said so: it includes the minutes before the save).
 */
export async function windowOutcome(view: PlanView, startIso: string, endIso: string, savedAtMs: number, nowMs: number, daily: WindowBar[], deps: GradeDeps): Promise<WindowOutcome | null> {
  if (nowMs < closeMsOf(endIso) + 30 * 60_000) return null;
  const want = sessionsIn(startIso, endIso);
  const bars = want.map((d) => daily.find((b) => b.date === d)).filter((b): b is WindowBar => !!b);
  if (!want.length || bars.length !== want.length) return null;
  if (view !== "daily") return outcomeOf(bars, "daily", null);
  const mins = await deps.minuteBars(endIso).catch(() => []);
  const fromMs = Math.floor(savedAtMs / 60_000) * 60_000 + 60_000;
  const after = mins.filter((b) => b.t >= fromMs && b.t < closeMsOf(endIso));
  const expected = Math.max(1, Math.round((closeMsOf(endIso) - fromMs) / 60_000));
  if (after.length >= expected * MINUTE_COVERAGE_MIN) {
    return outcomeOf([{ date: endIso, open: after[0].open, high: Math.max(...after.map((b) => b.high)), low: Math.min(...after.map((b) => b.low)), close: bars[0].close }], "minute", null);
  }
  return outcomeOf(bars, "daily", `the stored 1-minute bars cover ${after.length} of ${expected} minutes after the save, so the whole session's bar is used (it includes the minutes before the save)`);
}

/** Grade every plan whose window has closed. Both plans of a window are graded on the same outcome. */
export async function gradeDuePlans(nowMs: number, store: PlanStore, deps: GradeDeps): Promise<number> {
  const ours = store.ours().filter((r) => !r.grade && nowMs >= closeMsOf(r.endIso) + 30 * 60_000);
  const outside = store.outside().filter((r) => !r.grade && nowMs >= closeMsOf(r.endIso) + 30 * 60_000);
  if (!ours.length && !outside.length) return 0;
  let daily: WindowBar[] = [];
  try { daily = await deps.dailyBars(); } catch (e: any) { console.warn(`[game-plan] grading: daily bars not read (${e?.message ?? e})`); return 0; }
  let n = 0;
  const outcomes = new Map<string, WindowOutcome | null>();
  const outcomeFor = async (view: PlanView, key: string, startIso: string, endIso: string, savedAtMs: number) => {
    const k = `${view}|${key}`;
    if (!outcomes.has(k)) outcomes.set(k, await windowOutcome(view, startIso, endIso, savedAtMs, nowMs, daily, deps));
    return outcomes.get(k) ?? null;
  };
  for (const r of ours) {
    const o = await outcomeFor(r.view, r.key, r.startIso, r.endIso, r.savedAtMs);
    if (!o) continue;
    store.gradeOurs(r.view, r.key, gradePlan(r.spec, o), o, nowMs); n++;
  }
  for (const r of outside) {
    const mine = store.ourPlan(r.view, r.key);
    const o = await outcomeFor(r.view, r.key, r.startIso, r.endIso, mine?.savedAtMs ?? sessionOpenMs(r.startIso) ?? Date.parse(`${r.startIso}T14:30:00Z`));
    if (!o) continue;
    store.gradeOutside(r.id, gradePlan(specOfOutsidePlan(r.source, r.parsed, mine?.spec.startPrice ?? null), o), o, nowMs); n++;
  }
  if (n) console.log(`[game-plan] graded ${n} plan${n === 1 ? "" : "s"}`);
  return n;
}

// ── Our past 0DTE plans, rebuilt from rows stored then ─────────────────────

export interface RebuildDeps {
  mapDays: () => Array<{ date_et: string; first_at: number | null; first_json: string | null }>;
  pricedRows: () => Array<{ date: string; captured_at: number; spot: number; target_bull: number; target_bear: number }>;
  dailyBars: () => Promise<WindowBar[]>;
}

async function defaultRebuildDeps(): Promise<RebuildDeps | null> {
  if (editionFromEnv() === "demo") return null;
  const { sqlite } = await import("./storage");
  const has = (t: string) => !!sqlite.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`).get(t);
  const g = await defaultGradeDeps();
  return {
    mapDays: () => (has("odte_map_days") ? sqlite.prepare(`SELECT date_et, first_at, first_json FROM odte_map_days WHERE symbol = ? AND first_json IS NOT NULL ORDER BY date_et ASC`).all(SYMBOL) as any[] : []),
    pricedRows: () => (has("pulse_predictions") ? sqlite.prepare(`SELECT date, captured_at, spot, target_bull, target_bear FROM pulse_predictions ORDER BY captured_at ASC`).all() as any[] : []),
    dailyBars: g.dailyBars,
  };
}

/**
 * Rebuild our 0DTE plan for each past session that has a morning map stored and no plan yet (shared/planGrading.ts
 * rebuildDailySpec): only rows written by 9:45 AM ET that session; ladders from the completed daily bars before it.
 */
export async function rebuildPastDaily(nowMs: number, store: PlanStore, deps: RebuildDeps): Promise<{ rebuilt: number; skipped: Array<{ date: string; why: string }> }> {
  const today = etDate(nowMs);
  const days = deps.mapDays().filter((r) => r.date_et < today);
  const priced = deps.pricedRows();
  let bars: WindowBar[] = [];
  try { bars = await deps.dailyBars(); } catch { bars = []; }
  const { periodPivots } = await import("../shared/floorPivots");
  const { recentLevels } = await import("../shared/fractalLevels");
  const { etWallToEpochMs } = await import("../shared/exchangeCalendar");
  let rebuilt = 0;
  const skipped: Array<{ date: string; why: string }> = [];
  for (const r of days) {
    const key = `daily:${r.date_et}`;
    if (store.ourPlan("daily", key)) continue;
    let m: any = null;
    try { m = JSON.parse(String(r.first_json)); } catch { skipped.push({ date: r.date_et, why: "the morning map could not be read" }); continue; }
    const lm = m?.landmarks ?? {};
    const spot = num(m?.spot), pin = num(lm.pin);
    const ceiling = num(lm.wallAbove) ?? (pin != null && spot != null && pin > spot ? pin : null);
    const floor = num(lm.magnetBelow) ?? (pin != null && spot != null && pin < spot ? pin : null);
    const latestMs = etWallToEpochMs(r.date_et, REBUILD_LATEST_MIN);
    const openMs = etWallToEpochMs(r.date_et, REGULAR_OPEN_MIN);
    const p = priced.filter((x) => x.date === r.date_et && x.captured_at * 1000 >= openMs && x.captured_at * 1000 <= latestMs && fin(x.target_bull) && fin(x.target_bear))[0] ?? null;
    const before = bars.filter((b) => b.date < r.date_et);
    const piv = periodPivots("day", before, r.date_et);
    const ladder = [
      ...(piv.pivots ? [piv.pivots.p, piv.pivots.r1, piv.pivots.s1, piv.pivots.r2, piv.pivots.s2] : []),
      ...recentLevels(before, r.date_et, ["pdh", "pdl"]).map((x) => x.price),
      ...[ceiling, floor, num(lm.flip), pin].filter(fin),
    ].map((price) => ({ price }));
    const got = rebuildDailySpec({
      date: r.date_et, latestMs,
      map: r.first_at != null ? { atMs: r.first_at, value: { ceiling, floor, turningPoint: num(lm.flip), spot } } : null,
      priced: p ? { atMs: p.captured_at * 1000, value: { spot: p.spot, hi: p.target_bull, lo: p.target_bear } } : null,
      ladder,
    });
    if (!got.spec) { skipped.push({ date: r.date_et, why: got.why }); continue; }
    const ok = store.putOurs({ view: "daily", key, startIso: r.date_et, endIso: r.date_et, label: `session of ${r.date_et}`, savedAtMs: got.fromMs, kind: "rebuilt", plan: null, spec: got.spec, note: `left out: ${got.leftOut.join("; ")}`, rulesVersion: GAME_PLAN_RULES_VERSION });
    if (ok) rebuilt++;
  }
  return { rebuilt, skipped };
}

let rebuildState: { at: number; rebuilt: number; skipped: number; why: string | null } | null = null;

// ── The clock ───────────────────────────────────────────────────────────────

let ticking: Promise<void> | null = null;
export async function planTick(nowMs: number = Date.now()): Promise<void> {
  if (ticking) return ticking;
  ticking = (async () => {
    const st = await planStore();
    await saveDuePlans(nowMs, st).catch((e: any) => console.warn(`[game-plan] save failed: ${e?.message ?? e}`));
    // Past 0DTE sessions are rebuilt once a day (personal edition only).
    if (!rebuildState || etDate(rebuildState.at) !== etDate(nowMs)) {
      const rd = await defaultRebuildDeps().catch(() => null);
      if (rd) {
        const r = await rebuildPastDaily(nowMs, st, rd).catch((e: any) => ({ rebuilt: 0, skipped: [{ date: "", why: String(e?.message ?? e) }] }));
        rebuildState = { at: nowMs, rebuilt: r.rebuilt, skipped: r.skipped.length, why: r.skipped[0]?.why ?? null };
        if (r.rebuilt) console.log(`[game-plan] rebuilt ${r.rebuilt} past 0DTE plan${r.rebuilt === 1 ? "" : "s"} from stored rows (${r.skipped.length} sessions could not be)`);
      } else rebuildState = { at: nowMs, rebuilt: 0, skipped: 0, why: "the demo edition keeps no stored rows" };
    }
    await gradeDuePlans(nowMs, st, await defaultGradeDeps()).catch((e: any) => console.warn(`[game-plan] grading failed: ${e?.message ?? e}`));
    // The rule labels' own counts (server/levelActions.ts): personal edition only.
    await import("./levelActions").then((m) => m.levelActionTick(nowMs)).catch((e: any) => console.warn(`[level-actions] tick failed: ${e?.message ?? e}`));
  })().finally(() => { ticking = null; });
  return ticking;
}

let timer: NodeJS.Timeout | null = null;
/** Every minute. Runs in the demo edition too (memory only). */
export function startGamePlans(): void {
  if (timer) return;
  timer = setInterval(() => { void planTick().catch(() => {}); }, 60_000);
  (timer as any).unref?.();
  const first = setTimeout(() => { void planTick().catch(() => {}); }, 20_000);
  (first as any).unref?.();
}

// ── The scorecard ───────────────────────────────────────────────────────────

/** The scorecard of one view from the store. */
export async function getPlanScorecard(view: PlanView, nowMs: number = Date.now(), storeIn?: PlanStore): Promise<ScorecardView> {
  const st = storeIn ?? (await planStore());
  const by = new Map<string, ScoreWindowIn>();
  const win = (key: string, startIso: string, endIso: string) => { const w = by.get(key) ?? { key, startIso, endIso, plans: [] }; by.set(key, w); return w; };
  for (const r of st.ours(view)) win(r.key, r.startIso, r.endIso).plans.push({ who: "ours", name: "Ours", kind: r.kind, id: null, savedAtMs: r.savedAtMs, spec: r.spec, grade: r.grade, outcome: r.outcome, gradedAtMs: r.gradedAtMs, note: r.note });
  for (const r of st.outside(view)) {
    const mine = st.ourPlan(view, r.key);
    win(r.key, r.startIso, r.endIso).plans.push({ who: "outside", name: r.source, kind: "pasted", id: r.id, savedAtMs: r.updatedAtMs, spec: specOfOutsidePlan(r.source, r.parsed, mine?.spec.startPrice ?? null), grade: r.grade, outcome: r.outcome, gradedAtMs: r.gradedAtMs, note: null, parsed: r.parsed });
  }
  const note = view === "daily"
    ? (rebuildState ? `Past 0DTE plans rebuilt from rows stored by 9:45 AM ET each session: ${rebuildState.rebuilt} on the last pass${rebuildState.skipped ? `, ${rebuildState.skipped} sessions could not be (${rebuildState.why})` : ""}. Odds bands and unusual-volume areas were not stored then, so rebuilt plans state none.` : "Past 0DTE plans are rebuilt from rows stored each morning on the first pass after a restart.")
    : `${NO_REBUILD_WHY[view]}.`;
  return buildScorecard(view, [...by.values()], nowMs, st.keptIn, note);
}

/** The demo edition's sample scorecard (shared/gamePlanFixture.ts), labelled sample. */
export async function getScorecardFixture(view: PlanView, nowMs: number = Date.now()): Promise<ScorecardView | null> {
  if (editionFromEnv() !== "demo") return null;
  const { scorecardFixture } = await import("../shared/gamePlanFixture");
  return scorecardFixture(view, nowMs);
}

// ── Outside plans ───────────────────────────────────────────────────────────

export interface OutsideIn { source?: unknown; view?: unknown; text?: unknown }

/** Parse a paste for the confirm step (nothing saved). */
export async function previewOutside(body: OutsideIn, nowMs: number = Date.now()): Promise<{ ok: boolean; reason: string | null; source: string; view: PlanView; window: { key: string; startIso: string; endIso: string; label: string } | null; parsed: OutsidePlanParsed | null; lines: string[] }> {
  const { parsedLines } = await import("../shared/planParser");
  const source = cleanSourceName(body.source);
  const text = typeof body.text === "string" ? body.text : "";
  const ref = (await getGamePlan("weekly", nowMs).catch(() => null))?.spot ?? null;
  const parsed = text.trim() ? parseOutsidePlan(text, nowMs, ref) : null;
  const view: PlanView = (PLAN_VIEWS as readonly string[]).includes(String(body.view)) ? (body.view as PlanView) : parsed?.view ?? "weekly";
  const w = await windowFor(view, parsed, nowMs);
  const { BANNED_WORDS_RE } = await import("../shared/gamePlanRules");
  const reason = !source ? "type the source's name" : BANNED_WORDS_RE.test(source) ? "the source's name uses a word the app keeps off its screens; type another name" : !text.trim() ? "paste the plan's text" : !parsed || !parsedHasContent(parsed) ? "no level could be read from the text" : !w ? "the window could not be worked out" : null;
  return { ok: reason == null, reason, source, view, window: w, parsed, lines: parsed ? parsedLines(parsed) : [] };
}

/** The window a pasted plan is for: the one its header dates name, else the view's window now. */
async function windowFor(view: PlanView, p: OutsidePlanParsed | null, nowMs: number): Promise<{ key: string; startIso: string; endIso: string; label: string } | null> {
  const { planWindow: pw } = await import("../shared/gamePlan");
  if (p?.dates) {
    const at = Date.parse(`${p.dates.from}T14:00:00Z`);
    if (view === "daily") return pw("daily", at, null);
    if (view === "weekly") return pw("weekly", at, null);
    return pw(view, at, lastTradingOnOrBefore(p.dates.to));
  }
  const target = view === "monthly" || view === "quarterly" ? (await getGamePlan(view, nowMs).catch(() => null))?.window.endIso ?? null : null;
  if ((view === "monthly" || view === "quarterly") && !target) return null;
  return pw(view, nowMs, target);
}

export async function saveOutside(body: OutsideIn, nowMs: number = Date.now(), id: number | null = null): Promise<{ ok: boolean; reason: string | null; id: number | null }> {
  const pv = await previewOutside(body, nowMs);
  if (!pv.ok || !pv.parsed || !pv.window) return { ok: false, reason: pv.reason, id: null };
  const st = await planStore();
  const rawText = String(body.text).slice(0, 6000);
  if (id != null) {
    if (!st.outsideById(id)) return { ok: false, reason: "no such pasted plan", id: null };
    st.updateOutside(id, { source: pv.source, view: pv.view, key: pv.window.key, startIso: pv.window.startIso, endIso: pv.window.endIso, label: pv.window.label, rawText, parsed: pv.parsed, updatedAtMs: nowMs, rulesVersion: GAME_PLAN_RULES_VERSION });
    return { ok: true, reason: null, id };
  }
  const newId = st.addOutside({ source: pv.source, view: pv.view, key: pv.window.key, startIso: pv.window.startIso, endIso: pv.window.endIso, label: pv.window.label, rawText, parsed: pv.parsed, createdAtMs: nowMs, updatedAtMs: nowMs, rulesVersion: GAME_PLAN_RULES_VERSION });
  return { ok: true, reason: null, id: newId };
}

export async function deleteOutside(id: number): Promise<boolean> {
  return (await planStore()).deleteOutside(id);
}

/** One pasted plan for the edit form (its own text back to its owner, as plain text). */
export async function getOutside(id: number): Promise<{ id: number; source: string; view: PlanView; text: string } | null> {
  const r = (await planStore()).outsideById(id);
  return r ? { id: r.id, source: r.source, view: r.view, text: r.rawText } : null;
}
