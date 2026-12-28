// server/odteForward.ts
//
// The 0DTE forward computation (per-strike dealer GEX and charm on the
// nearest unsettled expiry, flip, pin, ATM straddle, projection path,
// session anchors, level map, projected candles), moved out of routes.ts so
// the 0DTE map (server/odteMap.ts) and the settle ledger can call it without
// an HTTP round trip. The route is a thin wrapper. Returns { status, body }:
// 503 bodies carry dataState and reason (chain or spot unavailable).

import { inSettlingWindow, lastSettledCloseMs } from "./schwabDataPolicy";
import { schwabNum } from "./schwabChainRows";
import { dollarGexPerPct, flipInputs, FLIP_DIV_YIELD, FLIP_RATE, repricedFlipFromChain } from "./gammaProfile";
import { contractStyle, contractYears, expiryOfKey, ivForClock } from "./chainClock";
import { timeToExpiry } from "./timeToExpiry";
import { etDate, nextTradingDay, REGULAR_OPEN_MIN, sessionCloseMinutes, sessionMinutes, weekLastTradingDay } from "./exchangeCalendar";
import { gamma as bsGammaOurClock } from "./greeks";
import { recomputeLevels, summarizeRecheck, type CheckContract, type LevelRecheck } from "../shared/odteLevelCheck";
import { charmTiltNorm, contractExposure } from "./greekExposure";
import { normCdf, wienerMap } from "../shared/odteWiener";
import { compareCloseDistributions, impliedClose } from "../shared/impliedClose";
import { estimateVarianceProfile, flatProfile, remainingVarianceTimeChange, type VarianceProfile } from "../shared/intradayVariance";
import { etDayMod } from "./spxMinuteBars";
import { strikeSpacing } from "../shared/odteMap";
import { charmByTime, type CharmContract } from "./charmByTime";
import { sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { buildOiBasis, chainReadMs, gammaWeighting, HYBRID_VOLUME_WEIGHT } from "../shared/gammaBasis";
import { levelCalcWord } from "../shared/levelPlainName";

/** The turning point's name inside a sentence, from the one table. */
const TURN = levelCalcWord("net-zero");

export interface OdteForwardResult { status: number; body: any }

/** Data sources, injectable for tests and the demo harness (default: server/schwab.ts). */
export interface OdteForwardDeps {
  getOptionChain: (symbol: string, dte: number) => Promise<any>;
  getPriceHistory: (symbol: string, periodType: string, period: number, frequencyType: string, frequency: number, extended: boolean) => Promise<any>;
  /** Time-of-day variance profile from the desk's stored $SPX 1-minute bars; omitted = flat. */
  varianceProfile?: () => Promise<VarianceProfile> | VarianceProfile;
}

/** The profile from the stored bars (spx_minute_bars), cached 30 min: a pure read of the desk's own data. */
let _profileCache: { at: number; p: VarianceProfile } | null = null;
export async function storedVarianceProfile(nowMs = Date.now()): Promise<VarianceProfile> {
  if (_profileCache && nowMs - _profileCache.at < 30 * 60_000) return _profileCache.p;
  let p: VarianceProfile;
  try {
    // storage is imported here, not at module load: tests and the demo harness
    // build the forward with injected deps and must not open the database.
    const { sqlite } = await import("./storage");
    // Last ~45 calendar days of bars is enough for 20 complete sessions.
    const rows = sqlite.prepare("SELECT t, open, close FROM spx_minute_bars WHERE t >= ? ORDER BY t").all(nowMs - 45 * 86_400_000) as Array<{ t: number; open: number; close: number }>;
    p = estimateVarianceProfile(rows, etDayMod);
  } catch (e: any) {
    p = flatProfile(`stored bars unreadable: ${String(e?.message ?? e).slice(0, 80)}`);
  }
  _profileCache = { at: nowMs, p };
  return p;
}

/** Days from now to the next trading day's expiry, at least 1 (today + tomorrow). */
export function chainDteWindow(nowMs: number): number {
  const today = etDate(nowMs);
  const next = nextTradingDay(today);
  const days = Math.round((Date.parse(`${next}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400_000);
  return Math.max(1, days);
}

/** Which expiry the map is built for: the nearest unsettled one (default), or the last one of that expiry's week. */
export type ExpiryPick = "nearest" | "week";

/**
 * The expiry key to read for a pick. "week" is the last unsettled expiry on or before the last trading day
 * of the week that holds the nearest unsettled expiry (so on a Friday evening it is next week's). When that
 * is the nearest expiry itself, `sameAsNearest` is true: the week's map would repeat today's.
 */
export function pickExpiryKey(liveKeysByDte: string[], pick: ExpiryPick): { key: string; weekEnd: string | null; sameAsNearest: boolean } {
  const nearest = liveKeysByDte[0];
  if (pick !== "week") return { key: nearest, weekEnd: null, sameAsNearest: true };
  const weekEnd = weekLastTradingDay(nearest.split(":")[0]);
  if (!weekEnd) return { key: nearest, weekEnd: null, sameAsNearest: true };
  const inWeek = liveKeysByDte.filter((k) => k.split(":")[0] <= weekEnd);
  const key = inWeek.length ? inWeek[inWeek.length - 1] : nearest;
  return { key, weekEnd, sameAsNearest: key === nearest };
}

/** Calendar days from today to the last trading day of the week that holds the next session (for the chain window). */
export function weekDteWindow(nowMs: number): number {
  const today = etDate(nowMs);
  const base = sessionCloseMinutes(today) != null ? today : nextTradingDay(today);
  // After today's close the nearest unsettled expiry is the next session's, whose week may be the next one.
  const candidates = [weekLastTradingDay(base), weekLastTradingDay(nextTradingDay(base))].filter((x): x is string => !!x);
  const far = candidates.sort().pop() ?? base;
  // One day more than the distance: the end date of a chain request has behaved as exclusive.
  return Math.max(chainDteWindow(nowMs), Math.round((Date.parse(`${far}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400_000) + 1);
}

/** First minute (ET) of a trading day from which pre-open option quotes are treated as fresh reads. */
export const PREOPEN_LIVE_FROM_MIN = 8 * 60;

/**
 * The instant the options are priced at: now during the session and from 8:00 AM ET before the open;
 * otherwise the settle of the last finished session (its close plus 15 minutes), so the same option data
 * gives the same levels however late it is and across restarts. In the 15 minutes after a close, before
 * that session has settled, it is now.
 */
export function pricingClockMs(sessionState: "preopen" | "intraday" | "closed", nowMinEt: number, nowMs: number): number {
  if (sessionState === "intraday") return nowMs;
  if (sessionState === "preopen" && nowMinEt >= PREOPEN_LIVE_FROM_MIN) return nowMs;
  if (inSettlingWindow(nowMs)) return nowMs;
  const settled = lastSettledCloseMs(nowMs);
  return settled != null && settled <= nowMs ? settled : nowMs;
}

/** The pricing clock for an instant, working out the session state from the exchange calendar itself. For
 *  every map that prices options (Heatseeker's too), so two maps of one expiry never disagree by the clock. */
export function pricingClockAt(nowMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(nowMs));
  const hh = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10) % 24;
  const mm = parseInt(parts.find((p) => p.type === "minute")?.value ?? "0", 10);
  const nowMin = hh * 60 + mm;
  const close = sessionCloseMinutes(etDate(nowMs));
  const state = close != null && nowMin < REGULAR_OPEN_MIN ? "preopen" : close != null && nowMin < close ? "intraday" : "closed";
  return pricingClockMs(state, nowMin, nowMs);
}

/**
 * The pricing clock of one chain, for a map built again on every request (the 12-expiry gamma map): while option quotes
 * are live, the time the chain itself was received, so every reply built from one chain gives one number; outside the
 * session, the last settle, as every other map. A chain with no receive time, or one from the future, is priced now.
 */
export function chainPricingClock(receivedAtMs: number | null | undefined, nowMs: number): number {
  const clock = pricingClockAt(nowMs);
  if (clock !== nowMs) return clock;
  return receivedAtMs != null && Number.isFinite(receivedAtMs) && receivedAtMs > 0 && receivedAtMs < nowMs ? pricingClockAt(receivedAtMs) : nowMs;
}

/** Which contract count the gamma figures use: open interest plus a quarter of today's volume (as served
 *  today), or open interest alone (the standard notional-gamma measure; master list X15). */
export type GammaWeightMode = "hybrid" | "oi";

/**
 * The option map every tab reads. Its gamma figures count OPEN INTEREST ALONE (owner, 2026-11-25 and
 * 2026-11-29: one weighting everywhere, the standard notional-gamma measure). The earlier blend added a
 * quarter of the day's volume; seen live, Schwab resets that volume figure after the close (it read 0 on a
 * Sunday), so blended levels moved when no position had changed.
 *
 * One fallback: when open interest does not sign the map (fewer than 10 contracts carry any, as on a new
 * expiry's first day or before the count is posted), the blend is used and the result says so
 * (`weightFallback`), because a labelled reading beats no levels.
 */
export async function buildOdteForward(symbolIn: string, nowMs: number = Date.now(), depsIn?: OdteForwardDeps, pick: ExpiryPick = "nearest", weightMode?: GammaWeightMode): Promise<OdteForwardResult> {
  if (weightMode) return buildOdteForwardWith(symbolIn, nowMs, depsIn, pick, weightMode);
  const oi = await buildOdteForwardWith(symbolIn, nowMs, depsIn, pick, "oi");
  if (oi.status !== 200 || (oi.body as any)?.gexValid !== false) return oi;
  const blend = await buildOdteForwardWith(symbolIn, nowMs, depsIn, pick, "hybrid");
  if (blend.status !== 200 || (blend.body as any)?.gexValid !== true) return oi;
  return { ...blend, body: { ...(blend.body as any), weightFallback: "open_interest_not_posted" } } as OdteForwardResult;
}

async function buildOdteForwardWith(symbolIn: string, nowMs: number, depsIn: OdteForwardDeps | undefined, pick: ExpiryPick, weightMode: GammaWeightMode): Promise<OdteForwardResult> {
  const contractWeight = (oi: number, vol: number) => (weightMode === "oi" ? oi : oi + vol * HYBRID_VOLUME_WEIGHT);
  const symbol = String(symbolIn || "$SPX").trim().toUpperCase() || "$SPX";
  // schwab.ts has narrower parameter types than the generic deps shape; the calls below stay inside them.
  const deps: OdteForwardDeps = depsIn ?? { ...((await import("./schwab")) as unknown as OdteForwardDeps), varianceProfile: storedVarianceProfile };
  const proj = await import("./odteProjection");
  // DTE window: 0-1 reaches today's and tomorrow's expiry. On a weekend or
  // holiday the next session is further away, so the window is widened to
  // reach it (Saturday: Monday is 2 days out); asking for 1 DTE then returned
  // no expiries and the map read "unavailable" all weekend.
  const dteWindow = pick === "week" ? weekDteWindow(nowMs) : chainDteWindow(nowMs);
  const [chain, hist] = await Promise.all([
    deps.getOptionChain(symbol, dteWindow),
    deps.getPriceHistory(symbol, "day", 2, "minute", 5, false).catch(() => ({ candles: [] as any[] })),
  ]);
  if ("error" in chain) {
    return { status: 503, body: { dataState: "unavailable", reason: "Option chain unavailable", error: (chain as any).error, message: "Option chain unavailable" } };
  }
  const spot = chain.underlying.last ?? null;
  if (!spot || spot <= 0) return { status: 503, body: { dataState: "no_spot", reason: "no underlying spot in the Schwab $SPX chain", error: "no_spot" } };

  // ── nearest expiry (min DTE) across both maps ──
  const dteOf = (ek: string) => { const n = parseFloat(ek.split(":")[1] || "99"); return isFinite(n) ? n : 99; };
  const allKeys = [...Object.keys(chain.callExpDateMap || {}), ...Object.keys(chain.putExpDateMap || {})];
  if (allKeys.length === 0) return { status: 503, body: { dataState: "unavailable", reason: "the Schwab chain returned no expiries", error: "no_expiries" } };
  // Nearest expiry that has not settled yet (after the close today's key
  // can still be listed; its contracts carry no risk).
  const liveKeys = allKeys.filter((k) => !timeToExpiry(expiryOfKey(k), { nowMs }).expired);
  if (liveKeys.length === 0) return { status: 503, body: { dataState: "unavailable", reason: "the Schwab chain has no unsettled expiry", error: "no_live_expiries" } };
  // `nearestKey` is the key the map is built for: the nearest unsettled expiry, or the week's last one.
  const picked = pickExpiryKey(Array.from(new Set(liveKeys)).sort((a, b) => dteOf(a) - dteOf(b)), pick);
  const nearestKey = picked.key;
  const nearestDte = dteOf(nearestKey);
  const expiryDate = nearestKey.split(":")[0];

  // ── ET session math ──
  const etParts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit", weekday: "short" }).formatToParts(new Date(nowMs));
  const get = (t: string) => etParts.find(p => p.type === t)?.value || "";
  const etHour = parseInt(get("hour"), 10) % 24;
  const etMin = parseInt(get("minute"), 10);
  const nowMin = etHour * 60 + etMin;
  // Session bounds from the exchange calendar: 13:00 close on half days;
  // a holiday/weekend reads as closed (next session = a full one).
  const todayEt = etDate(nowMs);
  const OPEN = REGULAR_OPEN_MIN;
  const todayClose = sessionCloseMinutes(todayEt);
  const CLOSE = todayClose ?? -1;
  const sessionLen = todayClose != null ? todayClose - OPEN : 390;
  let sessionState: "preopen" | "intraday" | "closed";
  let startMin: number; // minutes-from-open where projection starts
  if (todayClose != null && nowMin < OPEN) { sessionState = "preopen"; startMin = 0; }
  else if (todayClose != null && nowMin < CLOSE) { sessionState = "intraday"; startMin = nowMin - OPEN; }
  else { sessionState = "closed"; startMin = 0; }
  // The clock the options are priced at. During the session it is now. Outside it the option data is the
  // last session's, so it is priced at that session's settle, not at the wall clock: seen live 2026-11-25,
  // the card said "option data read 4:32 PM ET" all evening while its ceiling went 7,200 -> 7,300 and its
  // turning point 7,208 -> 7,242, because every hour on the clock re-priced the same data (a restart drops
  // the hold of server/odteMapHold.ts, and each deploy is a restart). From 8:00 AM ET on a trading day the
  // pre-open quotes are being re-read, so the clock is now again.
  const pricingMs = pricingClockMs(sessionState, nowMin, nowMs);
  // Projection window: the rest of today, or the whole NEXT session when closed
  // (its own length from the calendar: 210 minutes before a half day).
  const projMinutes = (sessionState === "closed" ? (sessionMinutes(nextTradingDay(todayEt)) || 390) : sessionLen) - startMin;
  const profile: VarianceProfile = deps.varianceProfile ? await deps.varianceProfile() : flatProfile("no stored-bar profile supplied");
  const minutesToClose = sessionState === "intraday" ? CLOSE - nowMin : projMinutes;

  // ── aggregate 0DTE-only per-strike GEX + charm ──
  const SQRT_2PI = Math.sqrt(2 * Math.PI);
  const phi = (x: number) => Math.exp(-0.5 * x * x) / SQRT_2PI;
  const invN = (p: number): number => {
    const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
    const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
    const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
    const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
    const plow = 0.02425, phigh = 1 - plow;
    const cl = Math.max(1e-6, Math.min(1 - 1e-6, p));
    let q: number, r: number;
    if (cl < plow) { q = Math.sqrt(-2 * Math.log(cl)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (cl > phigh) { q = Math.sqrt(-2 * Math.log(1 - cl)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = cl - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  };

  type Row = { strike: number; gex: number; charm: number; callOI: number; putOI: number; callMid: number; putMid: number; callIV: number; putIV: number; T?: number };
  const agg = new Map<number, Row>();
  const getRow = (k: number): Row => {
    let r = agg.get(k);
    if (!r) { r = { strike: k, gex: 0, charm: 0, callOI: 0, putOI: 0, callMid: 0, putMid: 0, callIV: 0, putIV: 0 }; agg.set(k, r); }
    return r;
  };
  // Greeks: one clock per contract (timeToExpiry via chainClock, calendar
  // minutes to the real settlement instant / 525,600) with sigma solved
  // for that T. The projection cone below stays on odteProjection's
  // trading-minute basis, converted from the same total variance.
  let atmTotalVar: number | null = null; // sigma^2 * T of the ATM contracts (calendar clock)
  const passes: Array<{ side: "C" | "P"; map: any }> = [
    { side: "C", map: chain.callExpDateMap },
    { side: "P", map: chain.putExpDateMap },
  ];
  let totalOI = 0, totalVol = 0, validGammaCount = 0, unpricedGammaCount = 0;
  // Two-sided mids only, for the chain's own settle distribution (a contract
  // priced at last is not a quote and would put a kink in the density).
  // One settlement style only: on a monthly Friday the date key holds SPX (AM) and
  // SPXW (PM) contracts, and a density needs call and put of the SAME settle.
  // The style with more two-sided contracts wins; the other is left out.
  const twoSidedByStyle = new Map<string, Map<number, { callMid: number | null; putMid: number | null }>>();
  // Strike and side whose row quote already comes from a close-settled contract.
  const rowQuotePm = new Map<string, boolean>();
  // The raw inputs of every contract counted, handed to the second calculation that checks the levels
  // (shared/odteLevelCheck.ts): quotes, weight and time only, nothing this function worked out from them.
  const checkContracts: CheckContract[] = [];
  // Every weighted contract with its solved volatility and time, for the hedging by hour (server/charmByTime.ts, V21).
  const charmContracts: CharmContract[] = [];
  for (const { side, map } of passes) {
    const strikes = map?.[nearestKey] || {};
    for (const sk of Object.keys(strikes)) {
      const strike = parseFloat(sk);
      if (!isFinite(strike)) continue;
      const row = getRow(strike);
      for (const c of strikes[sk] || []) {
        // schwabNum drops Schwab's -999 sentinels and non-numbers; a missing
        // field is 0 weight here (nothing to hedge), never a negative total.
        const oi = Math.max(0, schwabNum(c.openInterest) ?? 0);
        const vol = Math.max(0, schwabNum(c.totalVolume) ?? 0);
        const bid = schwabNum(c.bid), ask = schwabNum(c.ask), last = schwabNum(c.last);
        // Mid needs a two-sided quote; a no-bid contract is priced at last, not ask/2.
        const quoted = bid != null && ask != null && bid > 0 && ask >= bid;
        const mid = quoted ? (bid + ask) / 2 : (last ?? 0);
        const rawIV = schwabNum(c.volatility) ?? 0;
        const T = contractYears(nearestKey, c, pricingMs);
        if (!(T > 0)) continue; // settled (e.g. AM SPX after the open): not in the totals either
        if (quoted) {
          const style = String(contractStyle(c));
          let m = twoSidedByStyle.get(style);
          if (!m) twoSidedByStyle.set(style, (m = new Map()));
          const q = m.get(strike) ?? { callMid: null, putMid: null };
          if (side === "C") q.callMid = mid; else q.putMid = mid;
          m.set(strike, q);
        }
        totalOI += oi; totalVol += vol;
        const sqrtT = Math.sqrt(T);
        const sigmaClock = ivForClock({
          vendorIv: rawIV > 0 && rawIV < 500 ? rawIV / 100 : 0,
          bid: Number(c.bid), ask: Number(c.ask), spot, strike, T, type: side,
          r: FLIP_RATE, q: FLIP_DIV_YIELD, // the carry the gamma below is priced with
        });
        const ivPct = sigmaClock > 0 ? sigmaClock * 100 : 0; // calendar-clock IV, %
        // One date key can hold two contracts per strike and side (a monthly Friday: the index option that
        // settles at the open and the weekly that settles at the close). The row's quote, volatility and time
        // are taken from ONE of them, the close-settled one when both are there, so a straddle is never one
        // style's call plus the other's put. Open interest is summed across both.
        const styleKey = `${strike}|${side}`;
        const isPm = String(contractStyle(c)) === "PM";
        const takeQuote = isPm || !rowQuotePm.get(styleKey);
        if (isPm) rowQuotePm.set(styleKey, true);
        if (side === "C") { row.callOI += oi; if (takeQuote) { row.callMid = mid; row.callIV = ivPct; row.T = T; } }
        else { row.putOI += oi; if (takeQuote) { row.putMid = mid; row.putIV = ivPct; row.T = T; } }
        const weight = contractWeight(oi, vol); // hybrid by default: 0DTE OI is stale by design, volume carries intraday info
        if (weight <= 0) continue;
        checkContracts.push({ strike, side, weight, bid: Number(c.bid), ask: Number(c.ask), vendorIv: rawIV > 0 && rawIV < 500 ? rawIV / 100 : 0, T });
        const sigma = sigmaClock;
        charmContracts.push({ strike, side, weight, sigma: sigma > 0 ? sigma : 0, T });
        const sign = side === "C" ? 1 : -1;
        // GEX in $ per 1% move (gamma x contracts x 100 x S^2 x 0.01) on the
        // same basis as the Killbox, thermal map and gamma flip:
        // Black-Scholes gamma (r = FLIP_RATE, q = FLIP_DIV_YIELD) with our
        // clock T and sigma valid for it. The old line used Schwab's
        // vendor gamma (undocumented clock), so this map's walls and the
        // flip it is drawn against were on different gammas. A contract
        // with no usable sigma is left out and counted, not given a vendor value.
        const gamma = sigma > 0 ? bsGammaOurClock(spot, strike, sigma, T, FLIP_RATE, FLIP_DIV_YIELD) : 0;
        if (gamma > 0 && Number.isFinite(gamma)) { row.gex += sign * dollarGexPerPct(gamma, weight, spot); validGammaCount++; }
        else unpricedGammaCount++;
        if (sigma > 0) {
          // Dealer-signed $ delta-notional change to settlement (same-day
          // expiry: h = T), server/greekExposure.ts. The old line used
          // -phi(d1) d2 / (2 T sigma sqrt T) / 365 x S x 0.01: sign flipped and
          // 1/(sigma sqrt T) too large (~360x with 3 h left), so the tilt sat
          // at its clamp.
          row.charm += sign * contractExposure({ spot, strike, sigma, T, contracts: weight, r: FLIP_RATE, q: FLIP_DIV_YIELD, type: side }).charmPerDay;
        }
      }
    }
  }

  const rows = Array.from(agg.values()).filter(r => Math.abs(r.strike - spot) / spot <= 0.03).sort((a, b) => a.strike - b.strike);
  if (rows.length === 0) return { status: 503, body: { dataState: "unavailable", reason: "the Schwab chain has no usable strikes", error: "no_strikes" } };
  const netGex = rows.reduce((s, r) => s + r.gex, 0);
  const netCharm = rows.reduce((s, r) => s + r.charm, 0);
  const totalAbsGex = rows.reduce((s, r) => s + Math.abs(r.gex), 0) || 1;

  // levels — 0DTE-only walls, flip, pin
  let callWall: number | null = null, putWall: number | null = null, maxPos = 0, maxNeg = 0;
  for (const r of rows) {
    if (r.gex > maxPos) { maxPos = r.gex; callWall = r.strike; }
    if (r.gex < maxNeg) { maxNeg = r.gex; putWall = r.strike; }
  }
  // gamma flip: app-wide re-priced definition (gammaProfile.ts) on this
  // expiry, same hybrid weight and the same per-contract clock as above
  // (rowsFromChain defaults to chainClock.contractYears).
  const flipObj = repricedFlipFromChain(chain, spot, {
    r: FLIP_RATE,
    q: FLIP_DIV_YIELD,
    expiryKeys: [nearestKey],
    // Cleaned like the exposures above (Schwab sends -999 for "no value"): the turning point and the
    // exposures must count the same contracts.
    weight: (c: any) => contractWeight(Math.max(0, schwabNum(c?.openInterest) ?? 0), Math.max(0, schwabNum(c?.totalVolume) ?? 0)),
    lowPct: 0.95,
    highPct: 1.05,
    nLevels: 101,
    nowMs: pricingMs,
  });
  const gammaFlip: number | null = flipObj.zeroGamma;
  // pin candidate: largest POSITIVE exposure within ±1.5% of spot (the same
  // definition as the 0DTE map; a short-gamma pocket is not a pin).
  let pin: number | null = null, pinMag = 0;
  for (const r of rows) {
    if (r.gex > 0 && Math.abs(r.strike - spot) / spot <= 0.015 && r.gex > pinMag) { pinMag = r.gex; pin = r.strike; }
  }

  // ── ATM IV + straddle expected move ──
  let atmRow = rows[0];
  for (const r of rows) if (Math.abs(r.strike - spot) < Math.abs(atmRow.strike - spot)) atmRow = r;
  // atmIVPct: calendar-clock IV (comparable with the chain's IV column).
  let atmIVPct = (atmRow.callIV > 0 && atmRow.putIV > 0) ? (atmRow.callIV + atmRow.putIV) / 2 : (atmRow.callIV || atmRow.putIV || 0);
  if (atmIVPct > 0 && atmRow.T != null && atmRow.T > 0) atmTotalVar = (atmIVPct / 100) ** 2 * atmRow.T;
  // Both legs or nothing: one leg's mid is not a straddle.
  const straddle = atmRow.callMid > 0 && atmRow.putMid > 0 ? atmRow.callMid + atmRow.putMid : 0;
  const MIN_PER_YEAR = 252 * 390;
  let atmIVSource: "chain" | "straddle" = "chain";
  if (atmIVPct <= 0 && straddle > 0) {
    // Closed-market fallback: ATM straddle ~= 0.8 * S * sigma * sqrt(T) -> invert for sigma
    const tYears = projMinutes / MIN_PER_YEAR; // session minutes (210 on a half day)
    atmIVPct = (straddle / (0.8 * spot * Math.sqrt(tYears))) * 100;
    atmIVSource = "straddle";
  }
  // The projection (odteProjection) runs on trading minutes / (252 x 390).
  // Convert the calendar-clock total variance sigma^2*T to that basis over
  // the minutes left in the session, so sd to the close = S*sqrt(sigma^2*T)
  // (variance spread over the remaining session; no basis is mixed).
  const atmIV = atmIVSource === "chain" && atmTotalVar != null && projMinutes > 0
    ? Math.sqrt(atmTotalVar / (projMinutes / MIN_PER_YEAR))
    : atmIVPct / 100;
  const emSigma = atmIV > 0 ? spot * atmIV * Math.sqrt(projMinutes / MIN_PER_YEAR) : null;

  // ── path: 27 points (~every 15 min) ──
  const gexValid = validGammaCount >= 10; // need a real greek surface to trust regime/levels
  // The levels worked out a second time by separate code from the raw inputs (shared/odteLevelCheck.ts). A
  // failure of the check itself leaves it null: the card then says the check did not run, never "match".
  let levelRecheck: LevelRecheck | null = null;
  if (gexValid) {
    try {
      levelRecheck = summarizeRecheck(rows.map((r) => ({ strike: r.strike, gex: r.gex })), recomputeLevels({ spot, contracts: checkContracts, r: FLIP_RATE, q: FLIP_DIV_YIELD }));
    } catch { levelRecheck = null; }
  }
  const regime = !gexValid ? "indeterminate" : netGex >= 0 ? "long_gamma" : "short_gamma";
  const pinPullMax = regime === "long_gamma" && pin != null ? Math.min(0.6, pinMag / totalAbsGex) : 0;
  // Charm tilt: dealer charm flow to the close ($, = -netCharm) over gross
  // $ GEX per 1% (heuristic, clamped +-0.15 of the cone): greekExposure.charmTiltNorm.
  const charmNorm = charmTiltNorm(netCharm, totalAbsGex);
  const coneWiden = regime === "short_gamma" ? 1.15 : 1.0;
  const N = 26;
  const path: any[] = [];
  for (let i = 0; i <= N; i++) {
    const tMin = (projMinutes * i) / N;
    const prog = i / N;
    const sig = atmIV > 0 ? spot * atmIV * Math.sqrt(Math.max(tMin, 0.01) / MIN_PER_YEAR) * coneWiden : 0;
    const pinPull = pin != null ? (pin - spot) * pinPullMax * Math.pow(prog, 0.7) : 0;
    const charmTilt = charmNorm * sig;
    const median = spot + pinPull + charmTilt;
    const absMin = (sessionState === "intraday" ? nowMin : OPEN) + tMin;
    const hh = Math.floor(absMin / 60), mm = Math.floor(absMin % 60);
    path.push({
      minute: Math.round(tMin),
      et: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
      median: +median.toFixed(2),
      up1: +(median + sig).toFixed(2), dn1: +(median - sig).toFixed(2),
      up2: +(median + 2 * sig).toFixed(2), dn2: +(median - 2 * sig).toFixed(2),
    });
  }

  // ── session anchors + level map + projected candles ──
  const bars = proj.deriveSessionBars((hist as any)?.candles || [], nowMs);
  const sigmaToClose = emSigma ?? 0;
  const levelObj = gexValid
    ? { callWall, putWall, gammaFlip: gammaFlip != null ? +gammaFlip.toFixed(0) : null, pin }
    : { callWall: null, putWall: null, gammaFlip: null, pin: null };
  const levelMap = proj.buildLevelMap({
    spot, sigmaToClose, levels: levelObj,
    gexPeaks: rows.map(r => ({ strike: r.strike, gex: r.gex })),
    bars, totalAbsGex,
  });
  const candles = proj.projectCandles({
    spot, atmIV, projMinutes,
    startAbsMin: sessionState === "intraday" ? nowMin : OPEN,
    regime, pin: levelObj.pin, gammaFlip: levelObj.gammaFlip,
    callWall: levelObj.callWall, putWall: levelObj.putWall,
    pinPullMax, charmNorm, seed: proj.sessionSeed(),
  });

  // ── Wiener baseline (shared/odteWiener.ts): the plain random walk with the
  // market's own implied sigma to the close, no dealer overlay. Same chain
  // and bars as above: no extra Schwab request.
  const startAbsMin = sessionState === "intraday" ? nowMin : OPEN;
  const horizon = sessionState === "closed" ? "next_session" as const : "rest_of_today" as const;
  // Levels for the Wiener odds: the level map built WITHOUT the sigma rails
  // (rails are the model's own output and, in the deduplication, could
  // displace a nearby real level), nearest first.
  const wienerLevels = proj.buildLevelMap({ spot, sigmaToClose: 0, levels: levelObj, gexPeaks: rows.map(r => ({ strike: r.strike, gex: r.gex })), bars, totalAbsGex })
    .sort((a: any, b: any) => Math.abs(a.distance) - Math.abs(b.distance)).slice(0, 14);
  // Today's 0DTE chain must be today's expiry while the session runs; before
  // the next session, the next session's expiry.
  // Judged by the expiry's date against today's, not by the days-to-expiry number the chain carried when it
  // was fetched: a chain re-served from cache keeps the number it had then (last night's "1" for today's
  // expiry, or yesterday's "0").
  const expiryMismatch = horizon === "rest_of_today" ? expiryDate !== todayEt : expiryDate !== nextTradingDay(todayEt);
  const wiener = wienerMap({
    spot,
    // emSigma is the chain's IV only when the chain had IV; a straddle-derived
    // sigma goes in as the straddle (the model's own fallback, labelled).
    sigmaFromIv: atmIVSource === "chain" ? emSigma : null,
    straddle: straddle > 0 ? straddle : null,
    minutesLeft: projMinutes,
    startAbsMin,
    horizon,
    fromPreviousClose: sessionState !== "intraday",
    unavailableReason: !expiryMismatch ? null : horizon === "rest_of_today"
      ? `the nearest unsettled expiry is ${expiryDate}, not today: no 0DTE chain to take today's volatility from`
      : `the nearest unsettled expiry is ${expiryDate}, not the next session (${nextTradingDay(todayEt)}): its volatility covers more than one session`,
    levels: wienerLevels.map((L: any) => ({
      price: L.price, kind: L.kind, label: L.label,
      // "Traded earlier today" only describes today's session.
      touchedToday: horizon === "rest_of_today" && L.touched === true,
    })),
    bucket: strikeSpacing(rows.map((r) => r.strike)) ?? 5,
    // Time change from the desk's own variance profile over the projected
    // window (minute-of-session: 0 = 09:30). Intraday: from now to the close.
    // Closed or pre-open: the whole next (or today's) session.
    timeChange: remainingVarianceTimeChange(profile, startMin, startMin + projMinutes),
    varianceProfile: { source: profile.source, sessions: profile.sessions, note: profile.note, peakRatio: profile.peakRatio },
  });
  // The chain's own settle distribution beside the random walk's, over the
  // same strike spacing; a description of two models (shared/impliedClose.ts).
  const twoSided = [...twoSidedByStyle.values()].sort((a, b) => b.size - a.size)[0] ?? new Map();
  const implied = impliedClose(spot, [...twoSided.entries()].map(([strike, q]) => ({ strike, ...q })), strikeSpacing(rows.map((r) => r.strike)) ?? 5);
  const closeComparison = wiener.state === "ok" && wiener.sigmaToClose != null
    ? compareCloseDistributions({ spot, sigma: wiener.sigmaToClose }, implied, normCdf) : null;
  // Today's regular-session path so far (5-minute closes), for the left side of the chart.
  const todayPath = sessionState === "closed" && todayClose == null ? [] : ((hist as any)?.candles ?? [])
    .filter((c: any) => Number.isFinite(c?.datetime) && Number.isFinite(c?.close) && etDate(c.datetime) === todayEt)
    .map((c: any) => {
      const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(c.datetime));
      const m = (parseInt(p.find((x) => x.type === "hour")?.value || "0", 10) % 24) * 60 + parseInt(p.find((x) => x.type === "minute")?.value || "0", 10);
      // high and low ride along for the morning sheet (shared/morningSheet.ts): "reached" needs the bar's range, not its close.
      const hl = (x: unknown, fallback: number) => (Number.isFinite(Number(x)) ? +Number(x).toFixed(2) : fallback);
      const close = +Number(c.close).toFixed(2);
      return { min: m, close, high: hl(c.high, close), low: hl(c.low, close) };
    })
    // Completed bars only: a bar still forming (its end after now) is left out.
    .filter((x: { min: number }) => x.min >= OPEN && (todayClose == null || x.min < todayClose) && (sessionState !== "intraday" || x.min + 5 <= nowMin));

  // The chain's own provenance travels with the forward so every card shows
  // the data's age, not this computation's time (asOf). A chain re-served from
  // cache after a failed refresh is stale here and on the map.
  const chainAsOfMs: number | null = Number.isFinite(Number((chain as any).asOfMs)) ? Number((chain as any).asOfMs) : null;
  const chainStale = (chain as any).stale === true;
  return { status: 200, body: {
    // The instant the option exposures and the turning point are priced at (see pricingClockMs).
    pricedAsOfMs: pricingMs,
    symbol, asOf: new Date(nowMs).toISOString(), spot, source: (chain as any).source || "schwab",
    // When this server received the option chain. `chainAsOfMs` is the index's own last quote time, which
    // stands still after the close while option quotes and volume go on changing in the overnight session.
    // True when chainAsOfMs is the index's own quote time; otherwise it fell back to our receive time.
    chainAsOfIsIndexQuote: (chain as any).asOfBasis === "underlying_quote_time",
    chainReceivedAtMs: Number.isFinite(Number((chain as any).receivedAtMs)) ? Number((chain as any).receivedAtMs) : null,
    chainAsOfMs, chainAgeMs: chainAsOfMs != null ? Math.max(0, nowMs - chainAsOfMs) : null, chainStale,
    chainStaleReason: chainStale ? ((chain as any).staleReason ?? "re-served from cache after a failed refresh") : null,
    servedFromCache: (chain as any).servedFromCache === true, asOfBasis: (chain as any).asOfBasis ?? null,
    expiry: expiryDate, dte: nearestDte,
    // "week": built for the last expiry of the week instead of the nearest one. The projection path, the
    // minutes-to-close fields and the session volatility below still describe the next close, not that expiry.
    expiryPick: pick, weekEnd: picked.weekEnd, sameAsNearest: picked.sameAsNearest,
    bars, levelMap, candles,
    session: { state: sessionState, minutesToClose, projMinutes },
    atmIV: +(atmIVPct).toFixed(2), atmIVSource, gexValid,
    expectedMove: { sigma: emSigma != null ? +emSigma.toFixed(2) : null, straddle: straddle > 0 ? +straddle.toFixed(2) : null },
    netGex: gexValid ? +netGex.toFixed(0) : null, netCharm: gexValid ? +netCharm.toFixed(0) : null, regime,
    // units of the two numbers above (additive fields)
    netGexUnits: "$ per 1% spot move (dealer-signed)", netCharmUnits: "$ dealer delta-notional change to settlement, spot and vol held",
    gexBasis: `Black-Scholes gamma (r ${(FLIP_RATE * 100).toFixed(2)}%, q ${(FLIP_DIV_YIELD * 100).toFixed(2)}%), time to the real settlement instant, sigma solved from the mid inside 3 days; same rate and yield as this map's ${TURN}`,
    gexContracts: { priced: validGammaCount, unpriced: unpricedGammaCount },
    levelRecheck,
    levels: gexValid ? { callWall, putWall, gammaFlip: gammaFlip != null ? +gammaFlip.toFixed(0) : null, pin } : { callWall: null, putWall: null, gammaFlip: null, pin: null },
    flipInputs: flipInputs({ weight: weightMode === "oi" ? "open_interest" : "oi_plus_quarter_volume", universe: "single-expiry", expiryKeys: [nearestKey] }),
    weightTotals: { oi: totalOI, volume: totalVol },
    // Which session's open interest the weight uses, and the weight itself (shared/gammaBasis.ts).
    oiBasis: buildOiBasis(chainReadMs(chain as any), (chain as any).oiState),
    weighting: gammaWeighting(weightMode === "oi" ? "oi" : "oi_plus_quarter_volume"),
    path,
    // The path above is the dealer-positioning overlay (pin pull, charm tilt,
    // 15% wider in short gamma): rules of thumb, not part of the Wiener baseline.
    pathBasis: "dealer overlay (heuristic, untested): pin pull up to 60% toward the pin, charm tilt, cone 15% wider in short gamma",
    wiener,
    impliedClose: implied,
    closeComparison,
    todayPath,
    strikes: rows.map(r => ({ strike: r.strike, gex: +r.gex.toFixed(0), callOI: r.callOI, putOI: r.putOI })),
    // Additive (0DTE map): every re-priced zero crossing of this expiry's
    // net gamma within +-5% (the long-gamma band is read off these), the
    // session open from the chain's underlying, and the band of strikes used.
    gammaCrossings: gexValid ? flipObj.zeroCrossings.map((x) => +x.toFixed(2)) : null,
    sessionOpen: Number.isFinite(Number(chain.underlying?.openPrice)) && Number(chain.underlying?.openPrice) > 0 ? Number(chain.underlying.openPrice) : null,
    priorClose: bars.priorClose ?? (Number.isFinite(Number(chain.underlying?.close)) && Number(chain.underlying?.close) > 0 ? Number(chain.underlying.close) : null),
    strikeBandPct: 3,
    // Modelled hedging from time decay in each hour to the close; null when the map is not priced or no hour is left.
    charmByTime: gexValid ? charmByTime({ spot, contracts: charmContracts, day: expiryDate, pricedMs: pricingMs, openMs: sessionOpenMs(expiryDate), closeMs: sessionCloseMs(expiryDate), r: FLIP_RATE, q: FLIP_DIV_YIELD }) : null,
  } };
}
