// server/weekBoard.ts
//
// The Models tab's week board (shared/weekBoard.ts), owner, Sunday, December 13, 2026. This only gathers what the desk
// already computes and hands it to the pure builder; it adds no number of its own:
//   - the Week view's Game plan (server/gamePlan.ts): window, price, hold line, ceiling, floor, ladders, priced move
//   - /api/models (in-process): the Week view's CDF grid (only when its odds are option-priced) and VIX3M over VIX
//   - the chart's read (server/modelFractal.ts): Schwab's daily $SPX bars and every expiry's priced move
//   - Heatseeker's map (server/heatseeker.ts buildHeatseeker) of each remaining expiry of the week, all built from ONE
//     $SPX chain read through the week's last expiry: the same request, with the same window, the Heatseeker route makes
//     for that expiry (so the Week Game plan's read of it is shared, and a board build adds at most one chain request;
//     it used to ask the route once per weekday, five chain requests with five windows)
//   - /api/chain-audit (in-process), Outlook's read: each expiry's max pain
//   - the day-of-week timing test (server/dowTiming.ts): the test's line and the plain count by weekday
//   - /api/econ-week (in-process): the week's scheduled events
//   - the 60-minute and 15-minute moving-average stacks (server/mtfStack.ts)
//   - Schwab's daily $VIX closes
// From Friday's close to midnight Eastern, and on a holiday Friday, the plan's window is already next week while
// /api/models still prices the week that ended (server/horizonDates.ts): the gatherer checks that the Week view's
// last date and its odds grid's expiry fall inside the titled week, and otherwise passes neither on (staleWeek).
// A failed part says a fixed plain reason; a thrown error's own text never reaches a card (it is logged).
// Schwab is the only source for prices and chains. Each part fails on its own and says why; nothing is filled in.
// Read-only: nothing is saved, graded or sent. Held one minute.

import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { addDays } from "../shared/exchangeCalendar";
import { buildWeekBoard, notRead, type EventIn, type ExpiryIn, type Part, type StackIn, type WeekBoard, type WeekBoardInputs } from "../shared/weekBoard";
import { staleWeekOf, type GamePlan } from "../shared/gamePlan";

const SYMBOL = "$SPX";
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const num = (x: unknown) => (fin(x) ? x : null);
/** A thrown error is logged, and the card gets the fixed plain reason. */
const failed = (part: string, reason: string) => (e: any) => { console.warn(`[week-board] ${part}: ${String(e?.message ?? e).slice(0, 200)}`); return reason; };

/** One expiry's Heatseeker map, as the gatherer reads it. */
export interface HeatRead { iso: string; data: any | null; reason: string | null }

/**
 * The Heatseeker route's own chain window for an expiry (server/routes.ts /api/heatseeker): the days to it from the
 * server's local midnight plus seven, at least 2 and at most 180. Kept the same so one read serves both.
 */
export function heatChainWindow(expiryIso: string, nowMs: number): number {
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((new Date(`${expiryIso}T00:00:00`).getTime() - today.getTime()) / 86_400_000);
  return Math.max(2, Math.min(days + 7, 180));
}

/**
 * Every remaining expiry's map from one chain read through the last of them. `readChain` is asked once, whatever the
 * number of expiries; `build` is Heatseeker's own builder, given that chain and each expiry in turn.
 */
export async function heatsFromOneChain(
  sessions: readonly string[], nowMs: number,
  readChain: (dte: number) => Promise<any>,
  build: (chain: any, spot: number, expiry: string) => any,
): Promise<HeatRead[]> {
  if (!sessions.length) return [];
  const none = (reason: string) => sessions.map((iso) => ({ iso, data: null, reason }));
  let chain: any;
  try { chain = await readChain(heatChainWindow(sessions[sessions.length - 1], nowMs)); } catch (e) { return none(failed("chain", "the Schwab option chain was not read")(e)); }
  if (!chain || "error" in chain) return none(`the Schwab option chain was not read${chain?.dataState === "delayed" ? " (Schwab marked it delayed)" : ""}`);
  const u = chain.underlying ?? {};
  const spot = fin(u.last) && u.last > 0 ? u.last : fin(u.bid) && fin(u.ask) && u.bid > 0 && u.ask > 0 ? (u.bid + u.ask) / 2 : null;
  if (!spot) return none("the option chain holds no price");
  return sessions.map((iso) => {
    try {
      const data = build(chain, spot, iso);
      return { iso, data: data ? { ...data, chainAsOfMs: num(chain.asOfMs) } : null, reason: data ? null : "Heatseeker's map was not built" };
    } catch (e) { return { iso, data: null, reason: failed(`heat ${iso}`, "Heatseeker's map was not built")(e) }; }
  });
}

export interface WeekBoardDeps {
  plan: () => Promise<GamePlan>;
  models: () => Promise<{ data: any | null; reason: string | null }>;
  fractal: () => Promise<any | null>;
  /** Each remaining expiry's Heatseeker map (one chain read for all of them). */
  heats: (sessions: readonly string[]) => Promise<HeatRead[]>;
  audit: () => Promise<{ data: any | null; reason: string | null }>;
  timing: () => Promise<{ result: any | null; reason: string | null; sample: boolean; table?: any | null }>;
  econ: (mondayIso: string) => Promise<{ data: any | null; reason: string | null }>;
  stacks: () => Promise<any | null>;
  vix: () => Promise<{ bars: Array<{ date: string; close: number }>; reason: string | null; asOfMs: number | null }>;
  sample: boolean;
}

async function defaultDeps(nowMs: number): Promise<WeekBoardDeps> {
  const { callInternal } = await import("./internalApi");
  // A route's own failure text can hold an error's words: it is logged, and the card gets the fixed plain reason.
  const call = async (p: string, timeoutMs: number, reason: string) => {
    const r = await callInternal(p, { timeoutMs });
    if (r.ok && r.body) return { data: r.body, reason: null };
    console.warn(`[week-board] ${p.split("?")[0]} answered ${r.status}: ${String(r.body?.message ?? r.body?.reason ?? r.error ?? "").slice(0, 200)}`);
    return { data: null, reason };
  };
  return {
    sample: editionFromEnv() === "demo",
    plan: async () => (await import("./gamePlan")).getGamePlan("weekly", nowMs),
    // The same request the Game plan makes, so the two share one build.
    models: () => call("/api/models?symbol=^GSPC&experimental=1", 90_000, "the model's read failed"),
    fractal: async () => (await import("./modelFractal")).buildModelFractal("^GSPC"),
    heats: async (sessions) => {
      const { getOptionChain } = await import("./schwab");
      const { buildHeatseeker } = await import("./heatseeker");
      return heatsFromOneChain(sessions, nowMs, (dte) => getOptionChain(SYMBOL, dte), (chain, spot, expiry) => buildHeatseeker(chain, SYMBOL, spot, expiry));
    },
    audit: () => call(`/api/chain-audit?symbol=${encodeURIComponent(SYMBOL)}&dte=60`, 60_000, "Outlook's read failed"),
    timing: async () => (await import("./dowTiming")).getTimingResult(nowMs),
    econ: (mondayIso) => call(`/api/econ-week?from=${mondayIso}`, 12_000, "the calendar was not read"),
    stacks: async () => (await import("./mtfStack")).getMtfStack(SYMBOL),
    vix: async () => {
      const { getPriceHistory } = await import("./schwab");
      const ph = await getPriceHistory("$VIX", "month", 3, "daily", 1);
      const bars = (ph.candles ?? []).map((c: any) => ({ date: dailyBarEtDate(c.datetime, etDate), close: c.close })).filter((b) => fin(b.close) && b.close > 0);
      return { bars, reason: bars.length ? null : "Schwab returned no daily $VIX bars", asOfMs: num(ph.asOfMs) };
    },
  };
}

const stackOf = (t: any): StackIn | null => (t && typeof t.alignment === "string" ? { alignment: t.alignment, line: num(t.ema13) } : null);

/** Gather the board's inputs now. Every part that fails says why. */
export async function gatherWeekInputs(nowMs: number, deps: WeekBoardDeps): Promise<WeekBoardInputs> {
  const plan = await deps.plan();
  const mondayIso = plan.window.key.replace(/^weekly:/, "");
  const sessions = [0, 1, 2, 3, 4].map((d) => addDays(mondayIso, d)).filter((d) => isTradingDay(d) && (sessionCloseMs(d) ?? 0) > nowMs);
  const weekEnd = addDays(mondayIso, 4);
  const fail = (part: string, reason: string) => (e: any) => ({ data: null, reason: failed(part, reason)(e) });
  const [mr, fr, ar, tm, ec, st, vx, heats] = await Promise.all([
    deps.models().catch(fail("models", "the model's read failed")),
    deps.fractal().catch((e: any) => { failed("fractal", "")(e); return null; }),
    deps.audit().catch(fail("audit", "Outlook's read failed")),
    deps.timing().catch((e: any) => ({ result: null, reason: failed("timing", "")(e), sample: deps.sample, table: null })),
    deps.econ(mondayIso).catch(fail("calendar", "the calendar was not read")),
    deps.stacks().catch((e: any) => { failed("stacks", "")(e); return null; }),
    deps.vix().catch((e: any) => ({ bars: [], reason: failed("vix", "Schwab's daily $VIX bars were not read")(e), asOfMs: null })),
    deps.heats(sessions).catch((e: any) => sessions.map((iso) => ({ iso, data: null, reason: failed("heats", "Heatseeker's map was not read")(e) }))),
  ]);

  const h = mr.data?.horizons?.weekly ?? null;
  const a = h?.audit ?? null;
  // The titled week against the week the model prices: its last date has to fall inside Monday to Friday of the title.
  const inWeek = (iso: unknown) => typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso >= mondayIso && iso <= weekEnd;
  const target = typeof h?.targetIso === "string" ? h.targetIso : null;
  // One rule with the Game plan (shared/gamePlan.ts staleWeekOf): the view's last date outside the titled week.
  const staleWeek = h ? staleWeekOf(plan.window, target) : null;
  const priced = a?.scenarioProbSource === "risk-neutral-implied" && a?.impliedCdfGrid?.points?.length;
  const gridExpiry = priced ? a.impliedCdfGrid.expiry ?? null : null;
  // A grid for an expiry outside the titled week prices another week's close: not this board's odds.
  const gridOk = priced && !staleWeek && (gridExpiry == null || inWeek(gridExpiry));
  const cdf = gridOk ? { expiry: gridExpiry, points: a.impliedCdfGrid.points } : null;
  const { fullDate } = await import("../shared/fullDate");
  const oddsWhy = cdf ? null : !h ? mr.reason ?? "the Week view was not built"
    : priced && gridExpiry && !inWeek(gridExpiry) ? `the Week view's odds are for the close on ${fullDate(gridExpiry)}, outside this week`
    : "the Week view's odds are not option-priced right now (no accepted option-implied distribution)";

  const daily: WeekBoardInputs["daily"] = fr?.daily?.state === "ok" ? { state: "ok", reason: null, asOfMs: num(fr.daily.asOfMs), value: fr.daily.value ?? [] } : notRead([], "Schwab's daily $SPX bars were not read");
  const terms: WeekBoardInputs["terms"] = fr?.terms?.state === "ok" ? { state: "ok", reason: null, asOfMs: num(fr.terms.asOfMs), value: (fr.terms.value ?? []).map((t: any) => ({ expiry: t.expiry, oneSigma: t.oneSigma })) } : notRead([], "the option chain's priced moves were not read");

  const auditRows: any[] = ar.data?.audit?.expiries ?? [];
  const expiries: ExpiryIn[] = (heats ?? []).map(({ iso, data, reason }) => {
    const t = data?.totals;
    // Heatseeker answers with the nearest expiry it has: a map of another date is not this day's.
    const same = !data?.expiry || data.expiry === iso;
    const ok = !!data && data.dataState !== "unavailable" && !!t && same;
    const mp = auditRows.find((r) => r.expiry === iso);
    return {
      iso,
      heat: ok
        ? { state: "ok", reason: null, callWall: num(t.callWall), putWall: num(t.putWall), sign: t.gexSignAtSpot === 1 || t.gexSignAtSpot === -1 ? t.gexSignAtSpot : null, readAtMs: num(data.chainAsOfMs) ?? num(data.asOf) }
        : { state: "not_read", reason: !same ? `Heatseeker mapped ${data.expiry}, not this day's expiry` : reason ?? "Heatseeker's map was not read", callWall: null, putWall: null, sign: null, readAtMs: null },
      maxPain: mp && fin(mp.maxPain) && mp.oi > 0 ? { value: mp.maxPain, reason: null } : { value: null, reason: ar.data ? "Outlook's read has no open interest for this expiry" : ar.reason ?? "Outlook's read failed" },
    };
  });

  const { timingLine } = await import("../shared/dowTiming");
  // The timing read's own reason can be an error's text: a fixed plain one is said instead.
  const timingWhy = tm.result ? null : "Schwab's daily $SPX history was not read";
  const line = timingLine(tm.result ?? null, timingWhy);
  const sampleNote = tm.sample ? " Sample edition: counted on the simulated market's history, not real prices." : "";

  const days: any[] = Array.isArray(ec.data?.days) ? ec.data.days : [];
  const events: Part<Array<{ iso: string; events: EventIn[] }>> = ec.data
    ? { state: "ok", reason: null, asOfMs: fin(ec.data.asOf) ? ec.data.asOf * 1000 : null, value: days.map((d) => ({ iso: String(d.iso), events: (d.events ?? []).map((e: any) => ({ title: String(e.title ?? "").slice(0, 60), time: String(e.timeLabel ?? ""), estimated: e.estimated === true })) })) }
    : notRead([], ec.reason ?? "the calendar was not read");

  const stacks: WeekBoardInputs["stacks"] = st?.tfs ? { state: "ok", reason: null, asOfMs: num(st.asOf), value: { h1: stackOf(st.tfs["1h"]), m15: stackOf(st.tfs["15m"]) } } : notRead({ h1: null, m15: null }, "Schwab's 1-minute bars were not read");

  return {
    nowMs, sample: deps.sample, plan, staleWeek, cdf, oddsWhy, vixTerm: num(h?.vol?.termRatio), daily, terms,
    vix: vx.bars.length ? { state: "ok", reason: null, asOfMs: vx.asOfMs, value: vx.bars } : notRead([], vx.reason ?? "Schwab returned no daily $VIX bars"),
    stacks, expiries, maxPainAtMs: num(ar.data?.chainAsOfMs) ?? num(ar.data?.asOf),
    timing: { table: tm.table ?? null, reason: tm.table ? null : timingWhy ?? "the weekday count was not made", passFace: tm.sample ? null : line.show ? line.face : null, detail: `${line.detail}${sampleNote}` },
    events,
  };
}

let held: { at: number; board: WeekBoard } | null = null;
let inFlight: Promise<WeekBoard> | null = null;
const HOLD_MS = 60_000;

/** The week board now (held a minute; one build at a time). */
export async function getWeekBoard(nowMs: number = Date.now(), depsIn?: WeekBoardDeps): Promise<WeekBoard> {
  if (depsIn) return buildWeekBoard(await gatherWeekInputs(nowMs, depsIn));
  if (held && nowMs - held.at < HOLD_MS) return { ...held.board, nowMs };
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const board = buildWeekBoard(await gatherWeekInputs(nowMs, await defaultDeps(nowMs)));
    held = { at: nowMs, board };
    return board;
  })().finally(() => { inFlight = null; });
  return inFlight;
}
