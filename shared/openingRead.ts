// shared/openingRead.ts
//
// The 0DTE opening re-read (rules: shared/openingReadRules.ts). Pure: no I/O and no clock, the time is an
// argument, so the server (taking and keeping reads), the client (the Models card and chart) and the tests read
// one set of functions.
//
//   schedule      which read is due at an instant: the pre-market map (9:00 to 9:29 AM ET), the six marks
//                 (9:35 to 10:00 AM ET), and the checks after the lock (every 5 minutes to the close)
//   inputs        supply and demand at strikes from today's expiry (volume and premium since the open), the VIX and
//                 10-year quotes as read, each with its read time
//   flags         the hand-set rules, each a named flag with its rule's id; never a score
//   view          the state the card is in (closed, before 9:35, re-reading n of 6, locked, moved after lock,
//                 chain not read, stale) and the read whose levels are on screen
//   face          the card's words (at most 40 with Details closed) and its Details lines
//   chart         the Models Today levels with the re-read's ceiling, floor and turning point laid over them

import { levelCalcName, levelCalcWord, levelCalcTag } from "./levelPlainName";
import { etClock, etDate, etWallToEpochMs, isTradingDay, nextTradingDay, sessionCloseMinutes } from "./exchangeCalendar";
import { etTime, etTimeLabel } from "./etTime";
import { fullDate } from "./fullDate";
import {
  CONTESTED, DEFAULT_STRIKE_STEP, FLOW_LEVEL, LOCK_MIN, MARK_GRACE_MIN, OPENING_READ_RULES, OPENING_READ_RULES_VERSION,
  PREMARKET_FROM_MIN, PREMARKET_TO_MIN, QUOTE_CURRENT_MS, READ_MARKS_MIN, STALE_CHAIN_MS, STALE_VIEW_MS, TNX_TIMES_TEN_MAX, TNX_YIELD_MAX,
  VIX_MOVE_POINTS, WALL_MOVE_AFTER_LOCK, WATCH_EVERY_MIN, YIELD_MOVE_BP, ruleText,
} from "./openingReadRules";

// ── Types ───────────────────────────────────────────────────────────────────

export type ReadKind = "premarket" | "mark" | "watch";

export interface OpeningLevels {
  spot: number | null;
  /** The expiry the map is read from (today's, for a 0DTE read). */
  expiry: string | null;
  /** The map's ceiling (the call wall), floor (the put wall), turning point and magnet, as the map has them. */
  ceiling: number | null;
  floor: number | null;
  turningPoint: number | null;
  magnet: number | null;
  /** When Schwab produced the chain behind the map (epoch ms). */
  chainAsOfMs: number | null;
  /** Schwab re-served the chain after a failed refresh. */
  chainStale: boolean;
  /** Strike width near the money, from the chain (points). */
  strikeStep: number;
}

/** Volume and premium since the open at one strike of today's expiry. Premium: volume x last x 100 (the flow code's measure). */
export interface StrikeFlow { strike: number; callVol: number; putVol: number; callPrem: number; putPrem: number }

export interface FlowInputs {
  state: "ok" | "not_read";
  reason: string | null;
  atCeiling: StrikeFlow | null;
  atFloor: StrikeFlow | null;
  /** The strike with the most premium within the band, with its share of the band's premium. */
  top: (StrikeFlow & { prem: number; share: number }) | null;
  /** Premium within FLOW_LEVEL.withinPct of the price, all strikes. */
  bandPrem: number;
  /** Strikes of today's expiry counted. */
  strikes: number;
}

export interface QuoteInput {
  /** ok; not_current (older than QUOTE_CURRENT_MS, or Schwab marked it stale); no_time (no quote time given); not_read. */
  state: "ok" | "not_current" | "no_time" | "not_read";
  /** VIX in points; the 10-year in percent. */
  value: number | null;
  prevClose: number | null;
  /** VIX: points since the prior close. 10-year: basis points since the prior close. */
  change: number | null;
  /** The quote's own time (epoch ms). */
  readAtMs: number | null;
  reason: string | null;
  /** How the figure was read (the 10-year's units). */
  note: string | null;
}

export interface RegimeInputs { vix: QuoteInput; tenYear: QuoteInput }

export interface OpeningFlag {
  /** A rule id in OPENING_READ_RULES. */
  id: string;
  /** As shown on the card. */
  text: string;
}

export interface OpeningRead {
  dateEt: string;
  symbol: string;
  kind: ReadKind;
  /** Eastern minutes after midnight: the mark (575..600), the check's 5-minute slot, or the pre-market slot. */
  markMin: number;
  readAtMs: number;
  state: "ok" | "chain_not_read";
  reason: string | null;
  stale: boolean;
  staleWhy: string | null;
  levels: OpeningLevels | null;
  flags: OpeningFlag[];
  inputs: { flow: FlowInputs; regime: RegimeInputs; rulesVersion: string; thresholdPts?: number | null };
}

export type OpeningState = "closed" | "before" | "rereading" | "locked" | "moved" | "chain_not_read" | "stale";

export interface OpeningRecordSummary { sessions: number; touches: number; held: number; broke: number; rows: string[]; firstSession: string | null }

export interface OpeningView {
  version: string;
  symbol: string;
  dateEt: string;
  nowMs: number;
  state: OpeningState;
  /** Why the card is in this state, in plain words (closed, chain not read, stale). */
  reason: string | null;
  /** 1..6 while re-reading; the mark of the read on screen. */
  markIndex: number | null;
  marksTotal: number;
  /** The read whose levels are on screen (re-reading, locked, moved, and the last good read when the chain fails). */
  shown: OpeningRead | null;
  /** Today's last pre-market map kept (9:00 to 9:29 AM ET). */
  premarket: OpeningRead | null;
  lock: { readAtMs: number; markMin: number; fallback: boolean; thresholdPts: number; spotAtLock: number | null } | null;
  moved: { atMs: number; ceiling: [number, number] | null; floor: [number, number] | null } | null;
  /** Marks passed with no good read. */
  missed: number[];
  /** Every attempt today, oldest first, for the Details. */
  attempts: Array<{ kind: ReadKind; markMin: number; readAtMs: number; state: OpeningRead["state"]; reason: string | null; stale: boolean }>;
  /** "VIX" and/or "10-year yield" when not read: the levels are still shown, the context flag is missing. */
  contextMissing: string[];
  /** The next session's date (closed, before). */
  nextSession: string | null;
  /** The chart's ceiling, floor and turning point are the re-read's. */
  inCharge: boolean;
  /** How the locked levels held (option-level record's rule); null when not graded here. */
  record: OpeningRecordSummary | null;
  /** Why `record` is null: the demo edition keeps no bars, or the record could not be read (with the reason). */
  recordNote: string | null;
  /** The demo edition keeps reads in memory only. */
  keptIn: "database" | "memory";
  /** The map as the Models tab and the Signals card read it now (closed, before 9:35, nothing read yet): the pre-market map. */
  mapNow?: { levels: OpeningLevels | null; readAtMs: number; reason: string | null } | null;
  /** Set only on the demo edition's fixed examples (shared/openingReadFixture.ts): which state it shows. */
  fixture?: string | null;
}

// ── Schedule ────────────────────────────────────────────────────────────────

const minutesOf = (ms: number) => etClock(ms).minutes;

/** The six marks of a date as epoch ms; none on a weekend or holiday. Half days keep all six (the close is 1:00 PM). */
export function marksFor(date: string): number[] {
  if (!isTradingDay(date)) return [];
  return READ_MARKS_MIN.map((m) => etWallToEpochMs(date, m));
}

/** 1-based index of a mark ("3 of 6"); null for a minute that is not a mark. */
export function markIndexOf(markMin: number): number | null {
  const i = READ_MARKS_MIN.indexOf(markMin);
  return i < 0 ? null : i + 1;
}

/** "9:45 AM" for an Eastern minute of the day. */
export function clockOf(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

/**
 * The read due now, if any. `has(kind, markMin)` says whether that read is already kept; for a mark the caller counts
 * only a good read, so a failed attempt is tried again within the grace (and replaced by the first good one). Pre-market: one per
 * 5-minute slot from 9:00 to 9:29. Marks: within MARK_GRACE_MIN of each. After the lock: one per 5-minute slot
 * from 10:05 to the close, within the same grace.
 */
export function dueRead(nowMs: number, has: (kind: ReadKind, markMin: number) => boolean): { kind: ReadKind; markMin: number } | null {
  const date = etDate(nowMs);
  if (!isTradingDay(date)) return null;
  const close = sessionCloseMinutes(date);
  const m = minutesOf(nowMs);
  if (close == null) return null;
  if (m >= PREMARKET_FROM_MIN && m <= PREMARKET_TO_MIN) {
    const slot = Math.floor(m / WATCH_EVERY_MIN) * WATCH_EVERY_MIN;
    return has("premarket", slot) ? null : { kind: "premarket", markMin: slot };
  }
  for (const mk of READ_MARKS_MIN) {
    if (m >= mk && m < mk + MARK_GRACE_MIN) return has("mark", mk) ? null : { kind: "mark", markMin: mk };
  }
  if (m > LOCK_MIN && m < close) {
    const slot = Math.floor(m / WATCH_EVERY_MIN) * WATCH_EVERY_MIN;
    if (slot > LOCK_MIN && m < slot + MARK_GRACE_MIN && !has("watch", slot)) return { kind: "watch", markMin: slot };
  }
  return null;
}

// ── Inputs ──────────────────────────────────────────────────────────────────

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** The strike width near the money: the smallest gap between listed strikes within 2% of the price. */
export function strikeStepOf(strikes: readonly number[], spot: number | null): number {
  const near = [...new Set(strikes.filter((k) => fin(k) && (spot == null || Math.abs(k - spot) / spot <= 0.02)))].sort((a, b) => a - b);
  let step = Infinity;
  for (let i = 1; i < near.length; i++) step = Math.min(step, near[i] - near[i - 1]);
  return Number.isFinite(step) && step > 0 ? step : DEFAULT_STRIKE_STEP;
}

/** Volume and premium since the open per strike of one expiry, from the chain's contracts (day volume, last price). */
export function strikeFlowOf(contracts: ReadonlyArray<{ side: "C" | "P"; strike: number; expiry: string; volume: number | null; last: number | null }>, expiry: string): StrikeFlow[] {
  const by = new Map<number, StrikeFlow>();
  for (const c of contracts) {
    if (c.expiry !== expiry || !fin(c.strike)) continue;
    const vol = fin(c.volume) && c.volume > 0 ? c.volume : 0;
    const prem = vol > 0 && fin(c.last) && c.last > 0 ? vol * c.last * 100 : 0;
    const row = by.get(c.strike) ?? { strike: c.strike, callVol: 0, putVol: 0, callPrem: 0, putPrem: 0 };
    if (c.side === "C") { row.callVol += vol; row.callPrem += prem; } else { row.putVol += vol; row.putPrem += prem; }
    by.set(c.strike, row);
  }
  return [...by.values()].sort((a, b) => a.strike - b.strike);
}

/** The flow inputs one read keeps: the walls' strikes and the strike with the most premium near the price. */
export function flowInputsOf(rows: readonly StrikeFlow[] | null, levels: Pick<OpeningLevels, "spot" | "ceiling" | "floor">, reason: string | null = null): FlowInputs {
  if (!rows || !rows.length) return { state: "not_read", reason: reason ?? "no contracts of today's expiry in the chain", atCeiling: null, atFloor: null, top: null, bandPrem: 0, strikes: 0 };
  const at = (k: number | null) => (k == null ? null : rows.find((r) => r.strike === k) ?? null);
  const spot = levels.spot;
  const band = spot != null ? rows.filter((r) => Math.abs(r.strike - spot) / spot <= FLOW_LEVEL.withinPct) : [];
  const bandPrem = band.reduce((s, r) => s + r.callPrem + r.putPrem, 0);
  let top: FlowInputs["top"] = null;
  for (const r of band) {
    const prem = r.callPrem + r.putPrem;
    if (prem > 0 && (!top || prem > top.prem)) top = { ...r, prem, share: bandPrem > 0 ? prem / bandPrem : 0 };
  }
  return { state: "ok", reason: null, atCeiling: at(levels.ceiling), atFloor: at(levels.floor), top, bandPrem, strikes: rows.length };
}

/**
 * One quote as the re-read keeps it. `tnx`: Schwab's $TNX, read by range (shared/openingReadRules.ts): above 0 and
 * up to TNX_YIELD_MAX the yield in percent, up to TNX_TIMES_TEN_MAX ten times the yield, anything else not read; its
 * change is in basis points. A quote with no time is "time not stated" and, like one not current, raises no flag.
 */
export function quoteInputOf(
  q: { last: number | null; prevClose?: number | null; quoteTimeMs?: number | null; stale?: boolean | null } | null,
  nowMs: number, kind: "vix" | "tnx", missingReason: string,
): QuoteInput {
  const none = (reason: string): QuoteInput => ({ state: "not_read", value: null, prevClose: null, change: null, readAtMs: null, reason, note: null });
  if (!q || !fin(q.last) || q.last <= 0) return none(missingReason);
  let scale = 1;
  let note: string | null = null;
  if (kind === "tnx") {
    if (q.last <= TNX_YIELD_MAX) note = "Schwab's $TNX read as the yield in percent";
    else if (q.last <= TNX_TIMES_TEN_MAX) { scale = 0.1; note = "Schwab's $TNX quoted at ten times the yield, divided by 10"; }
    else return none(`Schwab's $TNX figure ${q.last} is outside the yield's range (0 to ${TNX_YIELD_MAX}, or ${TNX_YIELD_MAX} to ${TNX_TIMES_TEN_MAX} as ten times the yield)`);
  }
  const value = q.last * scale;
  const prev = fin(q.prevClose) && q.prevClose > 0 ? q.prevClose * scale : null;
  const change = prev == null ? null : kind === "tnx" ? Math.round((value - prev) * 100 * 10) / 10 : Math.round((value - prev) * 100) / 100;
  const at = fin(q.quoteTimeMs) ? q.quoteTimeMs : null;
  const base = { value, prevClose: prev, change, readAtMs: at, note };
  if (q.stale === true) return { ...base, state: "not_current", reason: "Schwab marked the quote stale" };
  if (at == null) return { ...base, state: "no_time", reason: "time not stated: the quote carried no time" };
  if (nowMs - at > QUOTE_CURRENT_MS) return { ...base, state: "not_current", reason: `quote from ${etTimeLabel(at)}, older than ${QUOTE_CURRENT_MS / 60_000} minutes` };
  return { ...base, state: "ok", reason: prev == null ? "no prior close in the quote" : null };
}

// ── Flags (hand-set rules; no score) ────────────────────────────────────────

const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const signed = (x: number, d = 2) => `${x >= 0 ? "+" : "-"}${Math.abs(x).toFixed(d)}`;

/** Supply-and-demand flags from the walls' strikes and the flow level. Each cites its rule's id. */
export function levelFlags(levels: OpeningLevels | null, flow: FlowInputs): OpeningFlag[] {
  const out: OpeningFlag[] = [];
  if (!levels || flow.state !== "ok") return out;
  const c = flow.atCeiling;
  if (levels.ceiling != null && c && c.putVol >= CONTESTED.minOppositeVolume && c.putVol >= CONTESTED.oppositeOverSame * c.callVol) out.push({ id: "contested-ceiling", text: "Ceiling contested" });
  const f = flow.atFloor;
  if (levels.floor != null && f && f.callVol >= CONTESTED.minOppositeVolume && f.callVol >= CONTESTED.oppositeOverSame * f.putVol) out.push({ id: "contested-floor", text: "Floor contested" });
  const t = flow.top;
  if (t && t.prem >= FLOW_LEVEL.minPremiumUsd && t.share >= FLOW_LEVEL.minShare) out.push({ id: "flow-level", text: `Flow level ${n0(t.strike)}` });
  return out;
}

/** VIX and 10-year context flags, only from quotes read and current. */
export function regimeFlags(r: RegimeInputs): OpeningFlag[] {
  const out: OpeningFlag[] = [];
  if (r.vix.state === "ok" && r.vix.change != null) {
    if (r.vix.change >= VIX_MOVE_POINTS) out.push({ id: "vix-up", text: "wider ranges" });
    else if (r.vix.change <= -VIX_MOVE_POINTS) out.push({ id: "vix-down", text: "narrower ranges" });
  }
  if (r.tenYear.state === "ok" && r.tenYear.change != null) {
    if (r.tenYear.change >= YIELD_MOVE_BP) out.push({ id: "yield-up", text: "rates rising" });
    else if (r.tenYear.change <= -YIELD_MOVE_BP) out.push({ id: "yield-down", text: "rates falling" });
  }
  return out;
}

export function flagsFor(levels: OpeningLevels | null, flow: FlowInputs, regime: RegimeInputs): OpeningFlag[] {
  return [...levelFlags(levels, flow), ...regimeFlags(regime)];
}

/** The wall-move threshold in points: the larger of 2 strikes and 0.3% of the price at the lock (hand-set). */
export function wallMoveThreshold(spotAtLock: number | null, strikeStep: number): number {
  const byStrikes = WALL_MOVE_AFTER_LOCK.strikes * (strikeStep > 0 ? strikeStep : DEFAULT_STRIKE_STEP);
  const byPrice = spotAtLock != null && spotAtLock > 0 ? WALL_MOVE_AFTER_LOCK.pctOfPrice * spotAtLock : 0;
  return Math.round(Math.max(byStrikes, byPrice) * 10) / 10;
}

/** Did the ceiling or the floor move at least the threshold from `base` to `next`? A wall that appears or disappears counts as moved. */
export function wallMoved(base: Pick<OpeningLevels, "ceiling" | "floor">, next: Pick<OpeningLevels, "ceiling" | "floor">, thresholdPts: number): { moved: boolean; ceiling: [number, number] | null; floor: [number, number] | null } {
  const one = (a: number | null, b: number | null): [number, number] | null => {
    if (a == null || b == null) return null;
    return Math.abs(b - a) >= thresholdPts ? [a, b] : null;
  };
  const ceiling = one(base.ceiling, next.ceiling), floor = one(base.floor, next.floor);
  const appeared = (base.ceiling == null) !== (next.ceiling == null) || (base.floor == null) !== (next.floor == null);
  return { moved: !!ceiling || !!floor || appeared, ceiling, floor };
}

// ── View ────────────────────────────────────────────────────────────────────

const okRead = (r: OpeningRead | null | undefined): r is OpeningRead => !!r && r.state === "ok" && !!r.levels;

/** Stale at read time: the chain was re-served after a failed refresh, or older than STALE_CHAIN_MS when read. */
export function staleAtRead(levels: OpeningLevels, readAtMs: number): string | null {
  if (levels.chainStale) return "Schwab re-served the chain after a failed refresh";
  if (levels.chainAsOfMs != null && readAtMs - levels.chainAsOfMs > STALE_CHAIN_MS) return `the chain was ${Math.round((readAtMs - levels.chainAsOfMs) / 60_000)} minutes old when read`;
  return null;
}

/** The chain's age, short, for the face: "chain 7 min old". */
function staleShort(r: OpeningRead): string {
  const l = r.levels;
  if (l?.chainStale) return "chain re-served";
  if (l?.chainAsOfMs != null) return `chain ${Math.round((r.readAtMs - l.chainAsOfMs) / 60_000)} min old`;
  return "chain old";
}

export function contextMissingOf(r: OpeningRead | null): string[] {
  if (!r) return [];
  const out: string[] = [];
  if (r.inputs.regime.vix.state === "not_read") out.push("VIX");
  if (r.inputs.regime.tenYear.state === "not_read") out.push("10-year yield");
  return out;
}

/**
 * The card's state at `nowMs` from today's kept reads. Order: closed (weekend, holiday, after the close) > before
 * 9:35 > chain not read > stale > moved after lock > locked > re-reading.
 */
export function buildOpeningView(rowsIn: readonly OpeningRead[], nowMs: number, opts: { symbol?: string; record?: OpeningRecordSummary | null; recordNote?: string | null; keptIn?: "database" | "memory" } = {}): OpeningView {
  const date = etDate(nowMs);
  const m = minutesOf(nowMs);
  const close = sessionCloseMinutes(date);
  const rows = rowsIn.filter((r) => r.dateEt === date).slice().sort((a, b) => a.readAtMs - b.readAtMs);
  const pre = rows.filter((r) => r.kind === "premarket");
  const premarket = [...pre].reverse().find(okRead) ?? null;
  const marks = rows.filter((r) => r.kind === "mark").sort((a, b) => a.markMin - b.markMin);
  const watches = rows.filter((r) => r.kind === "watch").sort((a, b) => a.markMin - b.markMin);
  const base: OpeningView = {
    version: OPENING_READ_RULES_VERSION, symbol: opts.symbol ?? "$SPX", dateEt: date, nowMs, state: "closed", reason: null,
    markIndex: null, marksTotal: READ_MARKS_MIN.length, shown: null, premarket, lock: null, moved: null, missed: [],
    attempts: rows.map((r) => ({ kind: r.kind, markMin: r.markMin, readAtMs: r.readAtMs, state: r.state, reason: r.reason, stale: r.stale })),
    contextMissing: [], nextSession: null, inCharge: false, record: opts.record ?? null,
    recordNote: opts.record ? null : opts.recordNote ?? "the record was not read", keptIn: opts.keptIn ?? "database",
  };
  if (!isTradingDay(date) || close == null) {
    return { ...base, state: "closed", reason: "no session today", nextSession: nextTradingDay(date), attempts: [] };
  }
  if (m >= close) return { ...base, state: "closed", reason: "the session has closed", nextSession: nextTradingDay(date) };
  if (m < READ_MARKS_MIN[0]) return { ...base, state: "before", nextSession: date, contextMissing: contextMissingOf(premarket) };

  const passed = READ_MARKS_MIN.filter((mk) => mk + MARK_GRACE_MIN <= m || marks.some((r) => r.markMin === mk));
  const missed = passed.filter((mk) => !marks.some((r) => r.markMin === mk && okRead(r)));
  const lockDone = m >= LOCK_MIN + MARK_GRACE_MIN || marks.some((r) => r.markMin === LOCK_MIN);

  if (!lockDone) {
    // Re-reading.
    const latest = marks[marks.length - 1] ?? null;
    const good = [...marks].reverse().find(okRead) ?? null;
    if (!latest) {
      if (m < READ_MARKS_MIN[0] + MARK_GRACE_MIN) return { ...base, state: "before", nextSession: date, missed, contextMissing: contextMissingOf(premarket) };
      return { ...base, state: "chain_not_read", reason: "no re-read was kept at 9:35 AM ET (the server was not reading)", missed };
    }
    const view = { ...base, missed, shown: good, markIndex: good ? markIndexOf(good.markMin) : null, inCharge: !!good, contextMissing: contextMissingOf(good) };
    if (latest.state !== "ok") return { ...view, state: "chain_not_read", reason: latest.reason ?? "the chain was not read" };
    if (good && good.stale) return { ...view, state: "stale", reason: good.staleWhy };
    if (nowMs - latest.readAtMs > STALE_VIEW_MS) return { ...view, state: "stale", reason: `no re-read since ${etTimeLabel(latest.readAtMs)}` };
    return { ...view, state: "rereading" };
  }

  // Locked.
  const lockRead = marks.find((r) => r.markMin === LOCK_MIN && okRead(r)) ?? [...marks].reverse().find(okRead) ?? null;
  if (!lockRead || !lockRead.levels) {
    const last = marks[marks.length - 1];
    return { ...base, state: "chain_not_read", missed, reason: last?.reason ? `no good read in the opening window (${last.reason})` : "no read was kept in the opening window" };
  }
  const thresholdPts = wallMoveThreshold(lockRead.levels.spot, lockRead.levels.strikeStep);
  const lock = { readAtMs: lockRead.readAtMs, markMin: lockRead.markMin, fallback: lockRead.markMin !== LOCK_MIN, thresholdPts, spotAtLock: lockRead.levels.spot };
  let cmp: OpeningRead = lockRead;
  let moved: OpeningView["moved"] = null;
  for (const w of watches) {
    if (!okRead(w) || w.stale) continue;
    const mv = wallMoved(cmp.levels!, w.levels!, thresholdPts);
    if (mv.moved) { moved = { atMs: w.readAtMs, ceiling: mv.ceiling, floor: mv.floor }; cmp = w; }
  }
  const view = { ...base, missed, lock, moved, shown: cmp, inCharge: true, markIndex: markIndexOf(lockRead.markMin), contextMissing: contextMissingOf(cmp) };
  if (cmp.stale) return { ...view, state: "stale", reason: cmp.staleWhy };
  return { ...view, state: moved ? "moved" : "locked" };
}

// ── Face and Details ────────────────────────────────────────────────────────

export interface LevelsLike { ceiling: number | null; floor: number | null; turningPoint: number | null; magnet: number | null }

export interface OpeningFace {
  title: string;
  /** Honest state chips. */
  chips: string[];
  levels: Array<{ name: string; value: string }>;
  /** Which read the four levels are and when (owner review R-S2: the magnet here and on Signals are one definition read
   *  at two times): "pre-market read 9:05 AM ET", "live map 3:10 PM ET", "re-read 9:45 AM ET". Null with no levels. */
  levelsRead?: string | null;
  /** One compact line against the pre-market map. */
  compare: string | null;
  flags: string[];
  /** VIX and 10-year, each with its read time; or "not read". */
  context: string[];
  /** The same context split for the card: the quote row, then its context flags (drawn as quiet chips). */
  contextRow: { line: string; flags: string[] } | null;
  testing: string;
}

const lv = (n: number | null | undefined) => (n == null ? "none" : n0(n));
const clockAt = (ms: number) => etTimeLabel(ms);

function levelsList(l: LevelsLike | null): OpeningFace["levels"] {
  if (!l) return [];
  return [
    { name: levelCalcName("net-calming-above"), value: lv(l.ceiling) },
    { name: levelCalcName("net-calming-below"), value: lv(l.floor) },
    { name: levelCalcName("net-zero"), value: lv(l.turningPoint) },
    { name: levelCalcName("pin-near-price"), value: lv(l.magnet) },
  ];
}

/** "Since pre-market: ceiling 7,350 → 7,375, floor unchanged". Null when nothing to compare. */
export function compareLine(pre: LevelsLike | null, now: LevelsLike | null): string | null {
  if (!pre || !now) return null;
  const part = (name: string, a: number | null, b: number | null) => (a == null && b == null ? null : a === b ? `${name} unchanged` : `${name} ${lv(a)} → ${lv(b)}`);
  const parts = [part(levelCalcWord("net-calming-above"), pre.ceiling, now.ceiling), part(levelCalcWord("net-calming-below"), pre.floor, now.floor)].filter(Boolean);
  return parts.length ? `Since pre-market: ${parts.join(", ")}` : null;
}

/**
 * VIX and the 10-year on one line, each with its read time: "VIX 17.20 +1.30 · 10Y 4.21% +6 bp · 9:45 AM ET"
 * when both were read in the same minute, else "VIX 17.20 +1.30 9:44 · 10Y 4.21% -6 bp 9:45 AM ET" (each time
 * written in full when the two differ in AM and PM). The context flags follow: "· wider ranges, rates rising".
 */
export function contextLine(r: RegimeInputs | null, flags: readonly OpeningFlag[]): string {
  const p = contextParts(r, flags);
  return p.flags.length ? `${p.line} · ${p.flags.join(", ")}` : p.line;
}

/** contextLine in two parts: the quote row, and its context flags (the card draws them as chips). */
export function contextParts(r: RegimeInputs | null, flags: readonly OpeningFlag[]): { line: string; flags: string[] } {
  if (!r) return { line: "VIX and 10Y not read", flags: [] };
  const v = r.vix, t = r.tenYear;
  const readV = v.state !== "not_read" && v.value != null, readT = t.state !== "not_read" && t.value != null;
  const old = (q: QuoteInput) => (q.state === "not_current" ? " (not current)" : q.state === "no_time" ? " (time not stated)" : "");
  const vTxt = readV ? `VIX ${v.value!.toFixed(2)}${v.change != null ? ` ${signed(v.change)}` : ""}` : "VIX not read";
  const tTxt = readT ? `10Y ${t.value!.toFixed(2)}%${t.change != null ? ` ${signed(t.change, 0)} bp` : ""}` : "10Y not read";
  const tv = readV ? v.readAtMs : null, tt = readT ? t.readAtMs : null;
  let body: string;
  if (tv != null && tt != null && etTime(tv) === etTime(tt)) body = `${vTxt}${old(v)} · ${tTxt}${old(t)} · ${etTimeLabel(tv)}`;
  else {
    const ampm = (ms: number) => etTime(ms).slice(-2);
    const short = (ms: number) => etTime(ms).replace(/ [AP]M$/, "");
    const bothSameHalf = tv != null && tt != null && ampm(tv) === ampm(tt);
    const vt = tv == null ? "" : ` ${bothSameHalf ? short(tv) : etTimeLabel(tv)}`;
    const tt2 = tt == null ? "" : ` ${etTimeLabel(tt)}`;
    body = `${vTxt}${vt}${old(v)} · ${tTxt}${tt2}${old(t)}`;
  }
  return { line: body, flags: flags.filter((f) => ["vix-up", "vix-down", "yield-up", "yield-down"].includes(f.id)).map((f) => f.text) };
}

function testingChip(rec: OpeningRecordSummary | null): string {
  return rec ? `In testing · n=${rec.touches}` : "In testing · not graded";
}

/**
 * The card's face (at most 40 words with Details closed, tested per state). `premarketLevels`: the pre-market map
 * the Models tab shows now (its Today levels), shown before 9:35 AM ET and when the market is closed. The comparison
 * is against today's kept pre-market map only; with none kept the line is left out and the Details say so.
 */
export function openingFace(v: OpeningView, premarketLevels: LevelsLike | null = null): OpeningFace {
  const preLv = v.premarket?.levels ?? null;
  const shown = v.shown?.levels ?? null;
  const flags = v.shown?.flags ?? v.premarket?.flags ?? [];
  const regime = v.shown?.inputs.regime ?? v.premarket?.inputs.regime ?? null;
  const testing = testingChip(v.record);
  const ctx = contextLine(regime, flags);
  const ctxRow = contextParts(regime, flags);
  const levelFlagsText = flags.filter((f) => !["vix-up", "vix-down", "yield-up", "yield-down"].includes(f.id)).map((f) => f.text);
  if (v.state === "closed" || v.state === "before") {
    const when = v.state === "closed" ? `Re-read starts 9:35 AM ET ${v.nextSession ? fullDate(v.nextSession) : ""}`.trim() : "Re-read starts 9:35 AM ET";
    const lvNow = v.mapNow?.levels ?? premarketLevels ?? preLv;
    return {
      title: "Pre-market map",
      chips: [v.state === "closed" ? "market closed" : "before 9:35 AM ET", when, ...(lvNow ? [] : ["map not read"])],
      levels: levelsList(v.mapNow?.levels ?? premarketLevels ?? preLv),
      levelsRead: v.mapNow?.levels ? `live map ${clockAt(v.mapNow.readAtMs)}` : premarketLevels ? "Models 0DTE levels" : preLv && v.premarket ? `pre-market read ${clockAt(v.premarket.readAtMs)}` : null,
      compare: null,
      flags: v.state === "before" ? levelFlagsText : [],
      context: v.state === "before" && v.premarket ? [ctx] : [],
      contextRow: v.state === "before" && v.premarket ? ctxRow : null,
      testing,
    };
  }
  const compare = compareLine(preLv, shown);
  if (v.state === "chain_not_read") {
    // The failure leads; the older read's flags and context stay in the Details.
    const at = v.attempts.filter((a) => a.kind === "mark").slice(-1)[0];
    return {
      title: `Chain not read${at ? ` ${clockOf(at.markMin)} ET` : ""}`,
      chips: [v.reason ? shortReason(v.reason) : "reason not given", v.shown ? `showing ${clockOf(v.shown.markMin)} read` : "pre-market map shown"],
      levels: levelsList(shown ?? v.mapNow?.levels ?? premarketLevels),
      levelsRead: shown && v.shown ? readOf(v.shown) : v.mapNow?.levels ? `live map ${clockAt(v.mapNow.readAtMs)}` : premarketLevels ? "Models 0DTE levels" : null,
      compare: v.shown ? compare : null,
      flags: [],
      context: [],
      contextRow: null,
      testing,
    };
  }
  let title: string;
  const chips: string[] = [];
  if (!v.lock) {
    title = `Opening re-read ${clockOf(v.shown!.markMin)} ET (${v.markIndex} of ${v.marksTotal})`;
    if (v.missed.length) chips.push(`${v.missed.length} missed`);
  } else if (v.moved) {
    title = `Wall moved after lock ${etTimeLabel(v.moved.atMs)}`;
    chips.push(`threshold ${n0(v.lock.thresholdPts)} pts`);
  } else {
    title = `Locked ${clockOf(v.lock.markMin)} ET`;
    chips.push(`threshold ${n0(v.lock.thresholdPts)} pts`);
    if (v.lock.fallback) chips.push("10:00 not read");
  }
  if (v.shown && v.shown.kind !== "premarket" && v.shown.inputs.flow.state === "not_read") chips.push("flow not read");
  if (v.state === "stale") {
    const last = v.attempts.filter((a) => a.kind !== "premarket").slice(-1)[0];
    chips.unshift(v.shown?.stale ? `stale: ${staleShort(v.shown)}` : `stale: no read since ${last ? etTimeLabel(last.readAtMs) : "9:35 AM ET"}`);
  }
  // The title already names the read and its time ("Opening re-read 9:45 AM ET", "Locked 10:00 AM ET").
  return { title, chips, levels: levelsList(shown), levelsRead: null, compare, flags: levelFlagsText, context: [ctx], contextRow: ctxRow, testing };
}
/** A read's set and time: "pre-market read 9:05 AM ET" or "re-read 9:45 AM ET". */
const readOf = (r: { kind: string; readAtMs: number }) => `${r.kind === "premarket" ? "pre-market read" : "re-read"} ${clockAt(r.readAtMs)}`;

/** A long reason cut to its first clause for a chip; the whole reason is in the Details. */
function shortReason(r: string): string {
  const s = r.split(/[;(:]/)[0].trim();
  const words = s.split(/\s+/);
  return words.length > 6 ? `${words.slice(0, 6).join(" ")}…` : s;
}

/** Every word of the face, in the order drawn (for the word budget). */
export function faceText(f: OpeningFace): string {
  return [f.title, ...f.chips, ...f.levels.map((l) => `${l.name} ${l.value}`), f.levelsRead ? `Levels: ${f.levelsRead}` : "", f.compare ?? "", ...f.flags, ...f.context, f.testing].filter(Boolean).join(" ");
}

const usdShort = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : `$${n0(n)}`);

function flowLine(name: string, s: StrikeFlow | null, k: number | null): string | null {
  if (k == null) return null;
  if (!s) return `${name} ${n0(k)}: no volume at that strike since the open.`;
  return `${name} ${n0(k)} since the open: ${n0(s.callVol)} calls (${usdShort(s.callPrem)}), ${n0(s.putVol)} puts (${usdShort(s.putPrem)}).`;
}

/** The Details lines: what the state means, every read, the inputs, every rule in plain words, the record. */
export function openingDetails(v: OpeningView): string[] {
  const out: string[] = [];
  const day = fullDate(v.dateEt);
  const stateWords: Record<OpeningState, string> = {
    closed: `Market closed (${v.reason ?? "no session"}). The levels shown are the pre-market map the Models tab reads now; the re-read starts at 9:35 AM ET${v.nextSession ? ` on ${fullDate(v.nextSession)}` : ""}.`,
    before: `Before 9:35 AM ET on ${day}: the levels shown are the pre-market map. The re-read reads the map at 9:35, 9:40, 9:45, 9:50, 9:55 and 10:00 AM ET, then locks the 10:00 map for the day.`,
    rereading: `Re-reading on ${day}: the map is read every 5 minutes from 9:35 to 10:00 AM ET. The Models chart's ceiling, floor and turning point are the latest re-read's.`,
    locked: `Locked on ${day}: the ${v.lock ? clockOf(v.lock.markMin) : "10:00 AM"} ET map is the day's map. It moves again only when the ceiling or the floor moves at least the wall-move threshold.`,
    moved: `Wall moved after lock on ${day}: a check after the lock found the ceiling or the floor at least the wall-move threshold from the locked map, so the chart now shows that read.`,
    chain_not_read: `Chain not read on ${day}: ${v.reason ?? "reason not given"}.${v.shown ? ` The levels shown are the ${clockOf(v.shown.markMin)} ET read.` : " The levels shown are the pre-market map."}`,
    stale: `Stale on ${day}: ${v.reason ?? "the read is old"}. The levels are shown as read; they are not current.`,
  };
  out.push(stateWords[v.state]);
  if (v.inCharge) out.push("From 9:35 AM ET the Models chart draws ceiling, floor and turning point from the re-read; after 10:00 AM ET it keeps the locked map while the Signals card and Heatseeker show the live map.");
  if (v.lock) out.push(`Wall-move threshold: ${v.lock.thresholdPts} points, the larger of ${WALL_MOVE_AFTER_LOCK.strikes} strikes and ${+(WALL_MOVE_AFTER_LOCK.pctOfPrice * 100).toFixed(2)}% of the price at the lock (${v.lock.spotAtLock != null ? n0(v.lock.spotAtLock) : "price not read"}). Hand-set.${v.lock.fallback ? ` The 10:00 AM map was not read; the ${clockOf(v.lock.markMin)} ET read is locked.` : ""}`);
  if (v.moved) out.push(`Moved after lock at ${etTimeLabel(v.moved.atMs)}: ${[v.moved.ceiling ? `ceiling ${n0(v.moved.ceiling[0])} → ${n0(v.moved.ceiling[1])}` : null, v.moved.floor ? `floor ${n0(v.moved.floor[0])} → ${n0(v.moved.floor[1])}` : null].filter(Boolean).join(", ") || "a wall appeared or disappeared"}.`);
  const s = v.shown;
  if (s?.levels) {
    const l = s.levels;
    out.push(`Read at ${etTimeLabel(s.readAtMs)} on ${fullDate(s.dateEt)} (${s.kind === "mark" ? `mark ${markIndexOf(s.markMin)} of ${v.marksTotal}` : s.kind === "watch" ? "check after the lock" : "pre-market"}): price ${l.spot != null ? n0(l.spot) : "not read"}, expiry ${l.expiry ? fullDate(l.expiry) : "not read"}, chain from ${l.chainAsOfMs != null ? etTimeLabel(l.chainAsOfMs) : "an unstated time"}, strikes ${l.strikeStep} points apart.`);
    const f = s.inputs.flow;
    if (f.state === "ok") {
      const lines = [flowLine(levelCalcName("net-calming-above"), f.atCeiling, l.ceiling), flowLine(levelCalcName("net-calming-below"), f.atFloor, l.floor)].filter((x): x is string => !!x);
      out.push(...lines);
      out.push(f.top ? `Most premium within ${+(FLOW_LEVEL.withinPct * 100).toFixed(2)}% of the price: ${n0(f.top.strike)}, ${usdShort(f.top.prem)} (${Math.round(f.top.share * 100)}% of ${usdShort(f.bandPrem)}), ${usdShort(f.top.callPrem)} in calls and ${usdShort(f.top.putPrem)} in puts.` : "No premium within the band since the open.");
      out.push(`Volume and premium since the open come from the day volume and last price of each contract in today's expiry (${f.strikes} strikes), read from the same chain as the map. Premium is volume times last price times 100, not the price each trade was done at; a chain total cannot say which side started each trade.`);
    } else out.push(`Supply and demand not read: ${f.reason ?? "reason not given"}. The level flags are missing; the levels are shown.`);
    const r = s.inputs.regime;
    const q = (name: string, x: QuoteInput, unit: string, chg: string) => (x.state === "not_read" || x.value == null
      ? `${name} not read: ${x.reason ?? "reason not given"}. The levels are still shown; this context flag is missing.`
      : `${name} ${x.value.toFixed(2)}${unit}${x.change != null ? `, ${signed(x.change, unit === "%" ? 0 : 2)}${chg} since the prior close (${x.prevClose != null ? x.prevClose.toFixed(2) + unit : "not read"})` : ", change since the prior close not read"}, quote time ${x.readAtMs != null ? etTimeLabel(x.readAtMs) : "not stated"}${x.state === "not_current" ? `; not current (${x.reason})` : ""}${x.note ? `; ${x.note}` : ""}.`);
    out.push(q("VIX", r.vix, "", " points"), q("10-year yield", r.tenYear, "%", " basis points"));
  }
  for (const f of s?.flags ?? []) out.push(`Flag "${f.text}": ${ruleText(f.id)}`);
  if (v.mapNow) out.push(v.mapNow.levels
    ? `The 0DTE map as read at ${etTimeLabel(v.mapNow.readAtMs)} (expiry ${v.mapNow.levels.expiry ? fullDate(v.mapNow.levels.expiry) : "not read"}): ceiling ${lv(v.mapNow.levels.ceiling)}, floor ${lv(v.mapNow.levels.floor)}, turning point ${lv(v.mapNow.levels.turningPoint)}, ${levelCalcWord("pin-near-price")} ${lv(v.mapNow.levels.magnet)}; the same map the Signals card and Heatseeker show.`
    : `The 0DTE map was not read at ${etTimeLabel(v.mapNow.readAtMs)}: ${v.mapNow.reason ?? "reason not given"}.`);
  if (v.premarket?.levels) out.push(`Pre-market map kept at ${etTimeLabel(v.premarket.readAtMs)}: ceiling ${lv(v.premarket.levels.ceiling)}, floor ${lv(v.premarket.levels.floor)}, turning point ${lv(v.premarket.levels.turningPoint)}, ${levelCalcWord("pin-near-price")} ${lv(v.premarket.levels.magnet)}.`);
  else if (v.state !== "closed") out.push("No pre-market map was kept today (9:00 to 9:29 AM ET); the comparison, if shown, is against the map the Models tab reads now.");
  const tries = v.attempts.filter((a) => a.kind === "mark");
  if (tries.length) out.push(`Marks today: ${tries.map((a) => `${clockOf(a.markMin)} ${a.state === "ok" ? (a.stale ? "read, stale" : "read") : `not read (${a.reason ?? "no reason"})`}`).join("; ")}.`);
  if (v.missed.length) out.push(`Missed marks: ${v.missed.map((mk) => clockOf(mk)).join(", ")} ET.`);
  const checks = v.attempts.filter((a) => a.kind === "watch");
  if (checks.length) out.push(`Checks after the lock: ${checks.length}, the last at ${etTimeLabel(checks[checks.length - 1].readAtMs)}${checks.some((a) => a.state !== "ok") ? `; ${checks.filter((a) => a.state !== "ok").length} not read` : ""}.`);
  out.push(v.record
    ? `How the locked levels held (in testing): ${v.record.touches} touches over ${v.record.sessions} sessions${v.record.firstSession ? ` since ${fullDate(v.record.firstSession)}` : ""}; ${v.record.held} held, ${v.record.broke} broke. ${v.record.rows.join(" ")}`
    : `How the locked levels held is not graded here: ${v.recordNote ?? "the record was not read"}. In testing.`);
  if (v.fixture) out.push(`Demo edition: a fixed example of the "${v.fixture.replace(/_/g, " ")}" state on sample data, for the layout check; not a read.`);
  out.push(v.keptIn === "memory" ? "Demo edition: reads are kept in memory only, on sample data, and lost on restart." : "Every read is kept in the database with its time, levels, flags and inputs.");
  for (const r of OPENING_READ_RULES) out.push(`Rule, ${r.name.toLowerCase()}: ${r.text}`);
  out.push(`Rules version ${OPENING_READ_RULES_VERSION}.`);
  return out;
}

// ── Where the Models levels come from while the re-read is in charge ───────

type ThreeName = "ceiling" | "floor" | "turning point";

/** Which of ceiling, floor and turning point the re-read supplies on screen now (those it read; the rest stay the model's). */
export function openingReplaced(v: OpeningView | null | undefined): ThreeName[] {
  const l = v?.inCharge ? v.shown?.levels ?? null : null;
  if (!l) return [];
  const out: ThreeName[] = [];
  if (l.ceiling != null) out.push("ceiling");
  if (l.floor != null) out.push("floor");
  if (l.turningPoint != null) out.push("turning point");
  return out;
}

const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * The Models header line while the re-read is in charge, in place of the served build's "the levels the Signals
 * card shows" (which stops being true after the lock). Null when the re-read is not in charge.
 *   re-reading  "Ceiling, floor and turning point are the 0DTE opening re-read's, read at 9:45 AM ET."
 *   locked      "Ceiling, floor and turning point are the 0DTE opening re-read's, locked at 10:00 AM ET; the Signals
 *               card shows the live map and can differ."
 *   moved       "... read at 10:40 AM ET, after a wall moved past the threshold from the 10:00 AM ET lock; the Signals
 *               card shows the live map and can differ."
 */
export function openingSourceLine(v: OpeningView | null | undefined): string | null {
  const names = openingReplaced(v);
  if (!v || !names.length || !v.shown) return null;
  const head = listOf(names);
  const lead = `${head.charAt(0).toUpperCase()}${head.slice(1)} ${names.length > 1 ? "are" : "is"} the 0DTE opening re-read's`;
  const rest = names.length < 3 ? ` The ${listOf((["ceiling", "floor", "turning point"] as ThreeName[]).filter((x) => !names.includes(x)))} ${names.length === 2 ? "is" : "are"} this model's own: the re-read did not read ${names.length === 2 ? "it" : "them"}.` : "";
  const live = "; the Signals card shows the live map and can differ.";
  if (v.lock && v.moved) return `${lead}, read at ${etTimeLabel(v.moved.atMs)}, after a wall moved past the threshold from the ${clockOf(v.lock.markMin)} ET lock${live}${rest}`;
  if (v.lock) return `${lead}, locked at ${clockOf(v.lock.markMin)} ET${v.lock.fallback ? " (10:00 AM not read)" : ""}${live}${rest}`;
  return `${lead}, read at ${etTimeLabel(v.shown.readAtMs)}.${rest}`;
}

/**
 * The served level source with the re-read laid over it: the three it supplies are no longer the model's own
 * (so no row is tagged "model's own count" for them), the read time is the re-read's, and the header line is
 * openingSourceLine. Null when the re-read is not in charge.
 */
export function openingLevelSource<L extends { view: "today" | "week"; expiry: string | null; shared: string[]; own: string[]; readAtMs?: number | null }>(
  ls: L | null | undefined, v: OpeningView | null | undefined,
): (L & { openingLine: string }) | null {
  const line = openingSourceLine(v);
  if (!line || !v?.shown?.levels) return null;
  const names = openingReplaced(v) as string[];
  const base = (ls ?? ({ view: "today", expiry: v.shown.levels.expiry, shared: [], own: [] } as unknown as L));
  return { ...base, shared: [...new Set([...base.shared, ...names])], own: base.own.filter((x) => !names.includes(x)), readAtMs: v.shown.readAtMs, openingLine: line };
}

// ── Chart ───────────────────────────────────────────────────────────────────

export interface ModelLevelLike { kind: string; price: number; label: string; name?: string; tag?: string; note?: string; side?: string; distBps?: number; status?: string; gex?: number }

const KIND_OF: Array<[keyof LevelsLike, string, string, string]> = [
  ["ceiling", "callWall", levelCalcTag("net-calming-above"), levelCalcTag("net-calming-above")],
  ["floor", "putWall", levelCalcTag("net-calming-below"), levelCalcTag("net-calming-below")],
  ["turningPoint", "zeroGamma", levelCalcTag("net-zero"), levelCalcTag("net-zero")],
];

/**
 * The Models Today levels with the re-read's ceiling, floor and turning point laid over them (when the re-read is
 * in charge). A level the model lacks is added; a level the re-read lacks keeps the model's. Pure: a new array.
 */
export function applyOpeningRead<T extends ModelLevelLike>(levels: readonly T[], v: OpeningView | null | undefined, spot: number): T[] {
  const l = v?.inCharge ? v.shown?.levels ?? null : null;
  if (!l) return levels as T[];
  const note = v!.state === "rereading" || (v!.state === "stale" && !v!.lock) ? `opening re-read ${clockOf(v!.shown!.markMin)} ET` : v!.state === "moved" ? `moved after lock ${etTimeLabel(v!.moved!.atMs)}` : `locked ${clockOf(v!.lock?.markMin ?? LOCK_MIN)} ET`;
  const out = levels.map((x) => ({ ...x })) as T[];
  for (const [key, kind, name, tag] of KIND_OF) {
    const price = l[key];
    if (price == null || !Number.isFinite(price)) continue;
    const side = Math.abs(price - spot) / spot < 0.0005 ? "at" : price > spot ? "resistance" : "support";
    const fields = { price, label: `${name} ${n0(price)}`, note, side, distBps: Math.round(((price - spot) / spot) * 10_000) };
    const i = out.findIndex((x) => x.kind === kind);
    if (i >= 0) { const { status: _s, gex: _g, ...rest } = out[i]; out[i] = { ...rest, ...fields } as T; }
    else out.push({ kind, name, tag, ...fields } as unknown as T);
  }
  return out;
}
