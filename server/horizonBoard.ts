// server/horizonBoard.ts
//
// The Models tab's horizon boards for the 0DTE, Month and 3 Months views (shared/horizonBoard.ts), owner, Sunday,
// December 13, 2026, 11:58 PM ET. Like server/weekBoard.ts, this only gathers what the desk already computes and hands it
// to the pure builder; it adds no number of its own:
//   - the view's Game plan (server/gamePlan.ts): window, price, hold line, ceiling, floor, ladders, priced move
//   - /api/models (in-process, the same request the plan makes): the view's CDF grid (only when option-priced), VIX3M
//     over VIX, and every built view's priced move for the nested ranges on the chart
//   - the chart's read (server/modelFractal.ts): Schwab's daily $SPX bars and every expiry's priced move
//   - Heatseeker's map (server/heatseeker.ts) of each listed expiry, all from ONE $SPX chain read through the last of them
//     (server/weekBoard.ts heatsFromOneChain), and Outlook's max pain for each (/api/chain-audit)
//   - the 60, 15 and 5-minute moving-average stacks (server/mtfStack.ts)
//   - the calendar: /api/econ-week (releases and the tracked companies' earnings) and server/volCalendar.ts (FOMC, CPI,
//     jobs, monthly and VIX expiries)
//   - Schwab's daily $VIX closes; 0DTE: the $VIX1D quote, two sessions of 15-minute $SPX bars, the opening re-read's
//     state and Heatseeker's 0DTE path to the close (server/odteForward.ts)
//   - 3 Months: the years zoom's regimes over Schwab's daily history (server/modelFractal.ts buildModelHistory)
// A failed part says a fixed plain reason; a thrown error's own text never reaches a card (it is logged). Schwab is the
// only source for prices and chains. Read-only: nothing is saved, graded or sent. Held two minutes per view.

import { editionFromEnv } from "../shared/edition";
import { addDays, etDate, isTradingDay, sessionCloseMs } from "../shared/exchangeCalendar";
import { dailyBarEtDate } from "../shared/macroCalendar";
import { optionEnvelopes, SEG_ORDER, type HorizonLike } from "../shared/modelFractal";
import {
  boardExpiries, buildHorizonBoard, tagDay, type BoardExpiryIn, type BoardHorizon, type HorizonBoard, type HorizonBoardInputs, type PathPoint,
} from "../shared/horizonBoard";
import { notRead, type EventIn, type Part, type StackIn } from "../shared/weekBoard";
import type { GamePlan } from "../shared/gamePlan";
import { heatsFromOneChain, type HeatRead } from "./weekBoard";

const SYMBOL = "$SPX";
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const num = (x: unknown) => (fin(x) ? x : null);
const failed = (part: string, reason: string) => (e: any) => { console.warn(`[horizon-board] ${part}: ${String(e?.message ?? e).slice(0, 200)}`); return reason; };

/** The times the agencies publish at, Eastern (FOMC: the decision statement). */
const VOL_TIME: Record<string, string> = { fomc: "2:00 PM ET", cpi: "8:30 AM ET", nfp: "8:30 AM ET" };

export interface HorizonBoardDeps {
  plan: (view: BoardHorizon) => Promise<GamePlan>;
  models: () => Promise<{ data: any | null; reason: string | null }>;
  fractal: () => Promise<any | null>;
  heats: (expiries: readonly string[]) => Promise<HeatRead[]>;
  audit: (dte: number) => Promise<{ data: any | null; reason: string | null }>;
  stacks: () => Promise<any | null>;
  econ: (mondayIso: string) => Promise<{ data: any | null; reason: string | null }>;
  vol: () => Promise<Array<{ date: string; type: string; label: string }>>;
  vix: () => Promise<{ bars: Array<{ date: string; close: number }>; reason: string | null; asOfMs: number | null }>;
  vix1d: () => Promise<{ value: number | null; asOfMs: number | null; reason: string | null }>;
  intraday: () => Promise<{ bars: Array<{ t: number; o: number; h: number; l: number; c: number }>; reason: string | null; asOfMs: number | null }>;
  opening: () => Promise<any | null>;
  path: () => Promise<{ data: any | null; reason: string | null }>;
  history: () => Promise<{ dates: string[]; closes: number[]; reason: string | null } | null>;
  sample: boolean;
}

async function defaultDeps(nowMs: number): Promise<HorizonBoardDeps> {
  const { callInternal } = await import("./internalApi");
  const call = async (p: string, timeoutMs: number, reason: string) => {
    const r = await callInternal(p, { timeoutMs });
    if (r.ok && r.body) return { data: r.body, reason: null };
    console.warn(`[horizon-board] ${p.split("?")[0]} answered ${r.status}: ${String(r.body?.message ?? r.body?.reason ?? r.error ?? "").slice(0, 200)}`);
    return { data: null, reason };
  };
  return {
    sample: editionFromEnv() === "demo",
    plan: async (view) => (await import("./gamePlan")).getGamePlan(view, nowMs),
    models: () => call("/api/models?symbol=^GSPC&experimental=1", 90_000, "the model's read failed"),
    fractal: async () => (await import("./modelFractal")).buildModelFractal("^GSPC"),
    heats: async (expiries) => {
      const { getOptionChain } = await import("./schwab");
      const { buildHeatseeker } = await import("./heatseeker");
      return heatsFromOneChain(expiries, nowMs, (dte) => getOptionChain(SYMBOL, dte), (chain, spot, expiry) => buildHeatseeker(chain, SYMBOL, spot, expiry));
    },
    audit: (dte) => call(`/api/chain-audit?symbol=${encodeURIComponent(SYMBOL)}&dte=${dte}`, 60_000, "Outlook's read failed"),
    stacks: async () => (await import("./mtfStack")).getMtfStack(SYMBOL),
    econ: (mondayIso) => call(`/api/econ-week?from=${mondayIso}`, 12_000, "the calendar was not read"),
    vol: async () => {
      const { buildVolCalendar } = await import("./volCalendar");
      // The calendar lists 90 days ahead: a second read from 30 days on covers the 3-month window's end.
      const a = buildVolCalendar(nowMs).events, b = buildVolCalendar(nowMs + 30 * 86_400_000).events;
      const seen = new Set<string>();
      return [...a, ...b].filter((e) => { const k = `${e.date}|${e.type}`; if (seen.has(k)) return false; seen.add(k); return true; }).map((e) => ({ date: e.date, type: e.type, label: e.label }));
    },
    vix: async () => {
      const { getPriceHistory } = await import("./schwab");
      const ph = await getPriceHistory("$VIX", "month", 3, "daily", 1);
      const bars = (ph.candles ?? []).map((c: any) => ({ date: dailyBarEtDate(c.datetime, etDate), close: c.close })).filter((b) => fin(b.close) && b.close > 0);
      return { bars, reason: bars.length ? null : "Schwab returned no daily $VIX bars", asOfMs: num(ph.asOfMs) };
    },
    vix1d: async () => {
      const { getQuotes } = await import("./schwab");
      const q = (await getQuotes(["$VIX1D"]))[0];
      return q && fin(q.last) && q.last > 0 ? { value: q.last, asOfMs: num(q.quoteTimeMs), reason: null } : { value: null, asOfMs: null, reason: "Schwab returned no $VIX1D quote" };
    },
    intraday: async () => {
      const { getPriceHistory } = await import("./schwab");
      const ph = await getPriceHistory(SYMBOL, "day", 2, "minute", 15, false);
      const bars = (ph.candles ?? []).map((c: any) => ({ t: c.datetime, o: c.open, h: c.high, l: c.low, c: c.close })).filter((b: any) => [b.t, b.o, b.h, b.l, b.c].every(fin));
      return { bars, reason: bars.length ? null : "Schwab returned no 15-minute $SPX bars", asOfMs: num(ph.asOfMs) };
    },
    opening: async () => (await import("./openingRead")).getOpeningView(nowMs),
    path: async () => {
      const { buildOdteForward } = await import("./odteForward");
      const r = await buildOdteForward("$SPX", nowMs);
      return r.status === 200 ? { data: r.body, reason: null } : { data: null, reason: "Heatseeker's 0DTE map was not built (the option chain was not read)" };
    },
    history: async () => (await import("./modelFractal")).buildModelHistory("^GSPC").then((h: any) => (h?.state === "ok" ? { dates: h.dates, closes: h.closes, reason: null } : { dates: [], closes: [], reason: "Schwab's daily history was not read" })),
  };
}

const stackOf = (t: any): StackIn | null => (t && typeof t.alignment === "string" ? { alignment: t.alignment, line: num(t.ema13) } : null);
/** "HH:MM" Eastern of a session date as epoch ms. */
async function etWall(iso: string, hhmm: string): Promise<number | null> {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const { etWallToEpochMs } = await import("../shared/exchangeCalendar");
  return etWallToEpochMs(iso, +m[1] * 60 + +m[2]);
}

/** Days of chain Outlook's read asks for: 60 on 0DTE and Month (the same read the week board makes), and on 3 Months
 *  the days to its last expiry plus five, at most 180. */
export function auditDte(h: BoardHorizon, lastExpIso: string, nowMs: number): number {
  if (h !== "quarterly") return 60;
  return Math.max(60, Math.min(180, Math.ceil((Date.parse(`${lastExpIso}T21:00:00Z`) - nowMs) / 86_400_000) + 5));
}

/** Does an option-implied grid for `expiry` belong to this view? 0DTE: the session's own expiry. Month and 3 Months: an
 *  expiry inside the window. */
export function gridFitsView(h: BoardHorizon, expiry: string, startIso: string, endIso: string): boolean {
  return h === "daily" ? expiry === endIso : expiry >= startIso && expiry <= endIso;
}

/** Why a priced grid was set aside, in words for the card. */
export function gridMismatchWhy(h: BoardHorizon, expiry: string | null, startIso: string, endIso: string): string {
  if (!expiry) return "the view's option-priced odds carry no expiry date, so they are not shown";
  const on = tagDay(expiry);
  return h === "daily"
    ? `the option-priced odds are for the close on ${on}, not this session (${tagDay(endIso)})`
    : `the option-priced odds are for the close on ${on}, outside this view (${tagDay(startIso)} to ${tagDay(endIso)})`;
}

/** Gather one view's inputs now. Every part that fails says why. */
export async function gatherHorizonInputs(h: BoardHorizon, nowMs: number, deps: HorizonBoardDeps): Promise<HorizonBoardInputs> {
  const plan = await deps.plan(h);
  const startIso = plan.window.startIso, endIso = plan.window.endIso;
  const exps = boardExpiries(h, startIso, endIso).filter((e) => isTradingDay(e.iso) && (sessionCloseMs(e.iso) ?? 0) > nowMs);
  const mondays: string[] = [];
  if (h !== "quarterly") {
    // 0DTE: the session's week; Month: each week of the window (at most five reads).
    let d = startIso;
    for (let k = 0; k < 6 && d <= endIso; k++) { const dow = new Date(`${d}T12:00:00Z`).getUTCDay(); const mon = addDays(d, -((dow + 6) % 7)); if (!mondays.includes(mon)) mondays.push(mon); d = addDays(mon, 7); if (h === "daily") break; }
  }
  const fail = (part: string, reason: string) => (e: any) => ({ data: null, reason: failed(part, reason)(e) });
  const lastExp = exps.length ? exps[exps.length - 1].iso : endIso;
  const dte = auditDte(h, lastExp, nowMs);
  const [mr, fr, ar, st, econs, vol, vx, v1, intra, opening, path, hist, heats] = await Promise.all([
    deps.models().catch(fail("models", "the model's read failed")),
    deps.fractal().catch((e: any) => { failed("fractal", "")(e); return null; }),
    deps.audit(dte).catch(fail("audit", "Outlook's read failed")),
    deps.stacks().catch((e: any) => { failed("stacks", "")(e); return null; }),
    Promise.all(mondays.map((m) => deps.econ(m).catch(fail("calendar", "the calendar was not read")))),
    deps.vol().catch((e: any) => { failed("vol calendar", "")(e); return null; }),
    deps.vix().catch((e: any) => ({ bars: [], reason: failed("vix", "Schwab's daily $VIX bars were not read")(e), asOfMs: null })),
    h === "daily" ? deps.vix1d().catch((e: any) => ({ value: null, asOfMs: null, reason: failed("vix1d", "Schwab's $VIX1D quote was not read")(e) })) : Promise.resolve({ value: null, asOfMs: null, reason: null }),
    h === "daily" ? deps.intraday().catch((e: any) => ({ bars: [], reason: failed("intraday", "Schwab's 15-minute $SPX bars were not read")(e), asOfMs: null })) : Promise.resolve({ bars: [], reason: "not asked on this view", asOfMs: null }),
    h === "daily" ? deps.opening().catch((e: any) => { failed("opening", "")(e); return null; }) : Promise.resolve(null),
    h === "daily" ? deps.path().catch(fail("path", "Heatseeker's 0DTE map was not built")) : Promise.resolve({ data: null, reason: null }),
    h === "quarterly" ? deps.history().catch((e: any) => { failed("history", "")(e); return null; }) : Promise.resolve(null),
    deps.heats(exps.map((e) => e.iso)).catch((e: any) => exps.map((x) => ({ iso: x.iso, data: null, reason: failed("heats", "Heatseeker's map was not read")(e) }))),
  ]);

  const hv = mr.data?.horizons?.[h] ?? null;
  const a = hv?.audit ?? null;
  const priced = a?.scenarioProbSource === "risk-neutral-implied" && a?.impliedCdfGrid?.points?.length;
  // The grid is this view's only when it prices the view's own expiry (review of #382): 0DTE's is the session's own
  // expiry, Month's and 3 Months' fall inside their window. A grid for another date is set aside and the card says so.
  const gridExpiry: string | null = priced ? a.impliedCdfGrid.expiry ?? null : null;
  const gridOk = !!gridExpiry && gridFitsView(h, gridExpiry, startIso, endIso);
  const cdf = priced && gridOk ? { expiry: gridExpiry, points: a.impliedCdfGrid.points } : null;
  const oddsWhy = cdf ? null
    : !hv ? mr.reason ?? "the view was not built"
    : priced ? gridMismatchWhy(h, gridExpiry, startIso, endIso)
    : "the view's odds are not option-priced right now (no accepted option-implied distribution)";

  const daily: HorizonBoardInputs["daily"] = fr?.daily?.state === "ok" ? { state: "ok", reason: null, asOfMs: num(fr.daily.asOfMs), value: fr.daily.value ?? [] } : notRead([], "Schwab's daily $SPX bars were not read");
  const terms: HorizonBoardInputs["terms"] = fr?.terms?.state === "ok" ? { state: "ok", reason: null, asOfMs: num(fr.terms.asOfMs), value: (fr.terms.value ?? []).map((t: any) => ({ expiry: t.expiry, oneSigma: t.oneSigma })) } : notRead([], "the option chain's priced moves were not read");

  const auditRows: any[] = ar.data?.audit?.expiries ?? [];
  const expiries: BoardExpiryIn[] = exps.map(({ iso, tag }) => {
    const hr = (heats ?? []).find((x) => x.iso === iso);
    const data = hr?.data, t = data?.totals;
    const same = !data?.expiry || data.expiry === iso;
    const ok = !!data && data.dataState !== "unavailable" && !!t && same;
    const mp = auditRows.find((r) => r.expiry === iso);
    return {
      iso, tag,
      heat: ok
        ? { state: "ok", reason: null, callWall: num(t.callWall), putWall: num(t.putWall), sign: t.gexSignAtSpot === 1 || t.gexSignAtSpot === -1 ? t.gexSignAtSpot : null, readAtMs: num(data.chainAsOfMs) ?? num(data.asOf) }
        : { state: "not_read", reason: data && !same ? `Heatseeker mapped ${data.expiry}, not this expiry` : hr?.reason ?? "Heatseeker's map was not read", callWall: null, putWall: null, sign: null, readAtMs: null },
      maxPain: mp && fin(mp.maxPain) && mp.oi > 0 ? { value: mp.maxPain, reason: null } : { value: null, reason: ar.data ? "Outlook's read has no open interest for this expiry" : ar.reason ?? "Outlook's read failed" },
    };
  });

  // Events: the calendar's releases and earnings (0DTE, Month) and the vol calendar's (every view), merged by day.
  const byDay = new Map<string, EventIn[]>();
  const push = (iso: string, e: EventIn) => { if (iso < startIso || iso > endIso) return; const l = byDay.get(iso) ?? []; if (!l.some((x) => x.title.toLowerCase() === e.title.toLowerCase())) l.push(e); byDay.set(iso, l); };
  const econOk = econs.filter((x) => x.data);
  for (const r of econOk) for (const d of (Array.isArray(r.data.days) ? r.data.days : [])) for (const e of (d.events ?? [])) {
    // Month: the week's releases come from the vol calendar's tier-one list and the earnings from this read.
    if (h === "monthly" && e.kind !== "EARN") continue;
    push(String(d.iso), { title: String(e.title ?? "").slice(0, 60), time: String(e.timeLabel ?? ""), estimated: e.estimated === true });
  }
  for (const e of vol ?? []) {
    if (h === "daily" && !["monthly_opex", "quad_witching", "vix_exp"].includes(e.type)) continue;
    if (h === "quarterly" && e.type === "vix_exp") continue;
    push(e.date, { title: e.label, time: VOL_TIME[e.type] ?? "", estimated: false });
  }
  const econWanted = mondays.length > 0;
  const eventsOk = vol != null && (!econWanted || econOk.length > 0);
  const events: HorizonBoardInputs["events"] = eventsOk
    ? { state: "ok", reason: null, asOfMs: nowMs, value: [...byDay.entries()].map(([iso, events]) => ({ iso, events })) }
    : notRead([], vol == null ? "the vol calendar was not read" : "the calendar was not read");
  const eventsFrom = h === "quarterly"
    ? "the desk's copies of the Federal Reserve's meeting calendar and the BLS release schedules, and the monthly expiry rule (third Friday)"
    : h === "monthly"
      ? "the desk's copies of the Federal Reserve's meeting calendar and the BLS release schedules, the monthly and VIX expiry rules, and the earnings calendar for the large companies the desk tracks"
      : "the official BLS and BEA calendars, the Federal Reserve's schedule, an exchange calendar and the earnings calendar for the large companies the desk tracks";

  const stacks: HorizonBoardInputs["stacks"] = st?.tfs ? { state: "ok", reason: null, asOfMs: num(st.asOf), value: { h1: stackOf(st.tfs["1h"]), m15: stackOf(st.tfs["15m"]), m5: stackOf(st.tfs["5m"]) } } : notRead({ h1: null, m15: null, m5: null }, "Schwab's 1-minute bars were not read");

  // 0DTE: the opening re-read's state and Heatseeker's path to the close.
  const op = h === "daily" && opening ? {
    state: String(opening.state ?? "not read"), inCharge: opening.inCharge === true, readAtMs: num(opening.shown?.readAtMs),
    lockedAtMs: num(opening.lock?.readAtMs), reason: typeof opening.reason === "string" ? opening.reason : null,
  } : null;
  let pathPart: HorizonBoardInputs["path"] = { ...notRead([] as PathPoint[], "not asked on this view"), basis: null };
  if (h === "daily") {
    const body = path.data;
    const pts: PathPoint[] = [];
    if (body && Array.isArray(body.path) && body.expiry === endIso) {
      for (const x of body.path) {
        const atMs = typeof x.et === "string" ? await etWall(endIso, x.et) : null;
        if (atMs != null && [x.median, x.up1, x.dn1].every(fin)) pts.push({ atMs, median: x.median, up1: x.up1, dn1: x.dn1 });
      }
    }
    pathPart = pts.length
      ? { state: "ok", reason: null, asOfMs: num(body.chainAsOfMs), value: pts, basis: typeof body.pathBasis === "string" ? body.pathBasis : "dealer overlay (heuristic, untested)" }
      : { ...notRead([] as PathPoint[], body && body.expiry !== endIso ? `Heatseeker's 0DTE map is for ${body.expiry}, not this session` : path.reason ?? "Heatseeker's 0DTE map was not built"), basis: null };
  }

  // 3 Months: the years zoom's regimes.
  let years: HorizonBoardInputs["years"] = notRead(null, "not asked on this view");
  if (h === "quarterly") {
    if (hist && hist.dates.length > 250) {
      const { priceRegimes } = await import("../shared/priceRegimes");
      years = { state: "ok", reason: null, asOfMs: nowMs, value: priceRegimes(hist.dates.map((d, k) => ({ date: d, close: hist.closes[k] }))) };
    } else years = notRead(null, hist?.reason ?? "Schwab's daily history was not read");
  }

  // Every built view's priced range at its own date, for the nested ends on the chart.
  const hs = mr.data?.horizons ?? {};
  const env = optionEnvelopes(hs as Partial<Record<"daily" | "weekly" | "monthly" | "quarterly", HorizonLike | null>>, nowMs);
  const nested = env.ranges.filter((r) => SEG_ORDER.includes(r.seg)).map((r) => ({ seg: r.seg, endIso: r.endIso, lo: r.lo, hi: r.hi }));

  return {
    horizon: h, nowMs, sample: deps.sample, plan, cdf, oddsWhy, vixTerm: num(hv?.vol?.termRatio), daily,
    intraday: intra.bars.length ? { state: "ok", reason: null, asOfMs: intra.asOfMs, value: intra.bars } : notRead([], intra.reason ?? "Schwab's 15-minute $SPX bars were not read"),
    terms, expiries, maxPainAtMs: num(ar.data?.chainAsOfMs) ?? num(ar.data?.asOf), stacks, events, eventsFrom,
    vix: vx.bars.length ? { state: "ok", reason: null, asOfMs: vx.asOfMs, value: vx.bars } : notRead([], vx.reason ?? "Schwab returned no daily $VIX bars"),
    vix1d: v1, opening: op, path: pathPart, years, nested,
  };
}

const held = new Map<BoardHorizon, { at: number; board: HorizonBoard }>();
const inFlight = new Map<BoardHorizon, Promise<HorizonBoard>>();
const HOLD_MS = 120_000;

/** One view's board now (held two minutes; one build at a time per view). */
export async function getHorizonBoard(h: BoardHorizon, nowMs: number = Date.now(), depsIn?: HorizonBoardDeps): Promise<HorizonBoard> {
  if (depsIn) return buildHorizonBoard(await gatherHorizonInputs(h, nowMs, depsIn));
  const hit = held.get(h);
  if (hit && nowMs - hit.at < HOLD_MS) return { ...hit.board, nowMs };
  const busy = inFlight.get(h);
  if (busy) return busy;
  const p = (async () => {
    const board = buildHorizonBoard(await gatherHorizonInputs(h, nowMs, await defaultDeps(nowMs)));
    held.set(h, { at: nowMs, board });
    return board;
  })().finally(() => { inFlight.delete(h); });
  inFlight.set(h, p);
  return p;
}

export type { Part };
