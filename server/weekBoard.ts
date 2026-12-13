// server/weekBoard.ts
//
// The Models tab's week board (shared/weekBoard.ts), owner, Sunday, December 13, 2026. This only gathers what the desk
// already computes and hands it to the pure builder; it adds no number of its own:
//   - the Week view's Game plan (server/gamePlan.ts): window, price, hold line, ceiling, floor, ladders, priced move
//   - /api/models (in-process): the Week view's CDF grid (only when its odds are option-priced) and VIX3M over VIX
//   - the chart's read (server/modelFractal.ts): Schwab's daily $SPX bars and every expiry's priced move
//   - /api/heatseeker (in-process) for each remaining expiry of the week: call wall, put wall, dealer gamma sign
//   - /api/chain-audit (in-process), Outlook's read: each expiry's max pain
//   - the day-of-week timing test (server/dowTiming.ts): the test's line and the plain count by weekday
//   - /api/econ-week (in-process): the week's scheduled events
//   - the 60-minute and 15-minute moving-average stacks (server/mtfStack.ts)
//   - Schwab's daily $VIX closes
// Schwab is the only source for prices and chains. Each part fails on its own and says why; nothing is filled in.
// Read-only: nothing is saved, graded or sent. Held one minute.

import { editionFromEnv } from "../shared/edition";
import { etDate, isTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { addDays } from "../shared/exchangeCalendar";
import { buildWeekBoard, notRead, type EventIn, type ExpiryIn, type Part, type StackIn, type WeekBoard, type WeekBoardInputs } from "../shared/weekBoard";
import type { GamePlan } from "../shared/gamePlan";

const SYMBOL = "$SPX";
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const num = (x: unknown) => (fin(x) ? x : null);
const why = (e: any) => String(e?.message ?? e ?? "the read failed").slice(0, 160);

export interface WeekBoardDeps {
  plan: () => Promise<GamePlan>;
  models: () => Promise<{ data: any | null; reason: string | null }>;
  fractal: () => Promise<any | null>;
  heat: (expiry: string) => Promise<{ data: any | null; reason: string | null }>;
  audit: () => Promise<{ data: any | null; reason: string | null }>;
  timing: () => Promise<{ result: any | null; reason: string | null; sample: boolean; table?: any | null }>;
  econ: (mondayIso: string) => Promise<{ data: any | null; reason: string | null }>;
  stacks: () => Promise<any | null>;
  vix: () => Promise<{ bars: Array<{ date: string; close: number }>; reason: string | null; asOfMs: number | null }>;
  sample: boolean;
}

async function defaultDeps(nowMs: number): Promise<WeekBoardDeps> {
  const { callInternal } = await import("./internalApi");
  const call = async (p: string, timeoutMs: number) => {
    const r = await callInternal(p, { timeoutMs });
    if (r.ok && r.body) return { data: r.body, reason: null };
    return { data: null, reason: String(r.body?.message ?? r.body?.reason ?? r.error ?? `answered ${r.status}`).slice(0, 160) };
  };
  return {
    sample: editionFromEnv() === "demo",
    plan: async () => (await import("./gamePlan")).getGamePlan("weekly", nowMs),
    // The same request the Game plan makes, so the two share one build.
    models: () => call("/api/models?symbol=^GSPC&experimental=1", 90_000),
    fractal: async () => (await import("./modelFractal")).buildModelFractal("^GSPC"),
    heat: (expiry) => call(`/api/heatseeker?symbol=${encodeURIComponent(SYMBOL)}&expiry=${expiry}`, 45_000),
    audit: () => call(`/api/chain-audit?symbol=${encodeURIComponent(SYMBOL)}&dte=60`, 60_000),
    timing: async () => (await import("./dowTiming")).getTimingResult(nowMs),
    econ: (mondayIso) => call(`/api/econ-week?from=${mondayIso}`, 12_000),
    stacks: async () => (await import("./mtfStack")).getMtfStack(SYMBOL),
    vix: async () => {
      const { getPriceHistory } = await import("./schwab");
      const ph = await getPriceHistory("$VIX", "month", 3, "daily", 1);
      const bars = (ph.candles ?? []).map((c: any) => ({ date: dailyBarEtDate(c.datetime, etDate), close: c.close })).filter((b) => fin(b.close) && b.close > 0);
      return { bars, reason: bars.length ? null : (ph as any).reason ?? "Schwab returned no daily $VIX bars", asOfMs: num(ph.asOfMs) };
    },
  };
}

const stackOf = (t: any): StackIn | null => (t && typeof t.alignment === "string" ? { alignment: t.alignment, line: num(t.ema13) } : null);

/** Gather the board's inputs now. Every part that fails says why. */
export async function gatherWeekInputs(nowMs: number, deps: WeekBoardDeps): Promise<WeekBoardInputs> {
  const plan = await deps.plan();
  const mondayIso = plan.window.key.replace(/^weekly:/, "");
  const sessions = [0, 1, 2, 3, 4].map((d) => addDays(mondayIso, d)).filter((d) => isTradingDay(d) && (sessionCloseMs(d) ?? 0) > nowMs);
  const fail = (e: any) => ({ data: null, reason: why(e) });
  const [mr, fr, ar, tm, ec, st, vx, heats] = await Promise.all([
    deps.models().catch(fail),
    deps.fractal().catch(() => null),
    deps.audit().catch(fail),
    deps.timing().catch((e: any) => ({ result: null, reason: why(e), sample: deps.sample, table: null })),
    deps.econ(mondayIso).catch(fail),
    deps.stacks().catch(() => null),
    deps.vix().catch((e: any) => ({ bars: [], reason: why(e), asOfMs: null })),
    Promise.all(sessions.map((iso) => deps.heat(iso).catch(fail).then((r) => ({ iso, ...r })))),
  ]);

  const h = mr.data?.horizons?.weekly ?? null;
  const a = h?.audit ?? null;
  const priced = a?.scenarioProbSource === "risk-neutral-implied" && a?.impliedCdfGrid?.points?.length;
  const cdf = priced ? { expiry: a.impliedCdfGrid.expiry ?? null, points: a.impliedCdfGrid.points } : null;
  const oddsWhy = cdf ? null : !h ? mr.reason ?? "the Week view was not built" : "the Week view's odds are not option-priced right now (no accepted option-implied distribution)";

  const daily: WeekBoardInputs["daily"] = fr?.daily?.state === "ok" ? { state: "ok", reason: null, asOfMs: num(fr.daily.asOfMs), value: fr.daily.value ?? [] } : notRead([], fr?.daily?.reason ?? "the chart's daily bars were not read");
  const terms: WeekBoardInputs["terms"] = fr?.terms?.state === "ok" ? { state: "ok", reason: null, asOfMs: num(fr.terms.asOfMs), value: (fr.terms.value ?? []).map((t: any) => ({ expiry: t.expiry, oneSigma: t.oneSigma })) } : notRead([], fr?.terms?.reason ?? "the option chain's priced moves were not read");

  const auditRows: any[] = ar.data?.audit?.expiries ?? [];
  const expiries: ExpiryIn[] = heats.map(({ iso, data, reason }) => {
    const t = data?.totals;
    // Heatseeker answers with the nearest expiry it has: a map of another date is not this day's.
    const same = !data?.expiry || data.expiry === iso;
    const ok = !!data && data.dataState !== "unavailable" && !!t && same;
    const mp = auditRows.find((r) => r.expiry === iso);
    return {
      iso,
      heat: ok
        ? { state: "ok", reason: null, callWall: num(t.callWall), putWall: num(t.putWall), sign: t.gexSignAtSpot === 1 || t.gexSignAtSpot === -1 ? t.gexSignAtSpot : null, readAtMs: num(data.chainAsOfMs) ?? num(data.asOf) }
        : { state: "not_read", reason: !same ? `Heatseeker mapped ${data.expiry}, not this day's expiry` : reason ?? data?.reason ?? "Heatseeker's map was not read", callWall: null, putWall: null, sign: null, readAtMs: null },
      maxPain: mp && fin(mp.maxPain) && mp.oi > 0 ? { value: mp.maxPain, reason: null } : { value: null, reason: ar.data ? "Outlook's read has no open interest for this expiry" : ar.reason ?? "Outlook's read failed" },
    };
  });

  const { timingLine } = await import("../shared/dowTiming");
  const line = timingLine(tm.result ?? null, tm.reason ?? null);
  const sampleNote = tm.sample ? " Sample edition: counted on the simulated market's history, not real prices." : "";

  const days: any[] = Array.isArray(ec.data?.days) ? ec.data.days : [];
  const events: Part<Array<{ iso: string; events: EventIn[] }>> = ec.data
    ? { state: "ok", reason: null, asOfMs: fin(ec.data.asOf) ? ec.data.asOf * 1000 : null, value: days.map((d) => ({ iso: String(d.iso), events: (d.events ?? []).map((e: any) => ({ title: String(e.title ?? "").slice(0, 60), time: String(e.timeLabel ?? ""), estimated: e.estimated === true })) })) }
    : notRead([], ec.reason ?? "the calendar was not read");

  const stacks: WeekBoardInputs["stacks"] = st?.tfs ? { state: "ok", reason: null, asOfMs: num(st.asOf), value: { h1: stackOf(st.tfs["1h"]), m15: stackOf(st.tfs["15m"]) } } : notRead({ h1: null, m15: null }, "Schwab's 1-minute bars were not read");

  return {
    nowMs, sample: deps.sample, plan, cdf, oddsWhy, vixTerm: num(h?.vol?.termRatio), daily, terms,
    vix: vx.bars.length ? { state: "ok", reason: null, asOfMs: vx.asOfMs, value: vx.bars } : notRead([], vx.reason ?? "Schwab returned no daily $VIX bars"),
    stacks, expiries, maxPainAtMs: num(ar.data?.chainAsOfMs) ?? num(ar.data?.asOf),
    timing: { table: tm.table ?? null, reason: tm.reason ?? null, passFace: tm.sample ? null : line.show ? line.face : null, detail: `${line.detail}${sampleNote}` },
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
