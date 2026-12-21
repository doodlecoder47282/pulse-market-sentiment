// Net option premium through the session, from the terminal's own five-minute contract record. Pure.
//
// One source for three panels (docs/HMDI_FRAMEWORK.md section 9): Net premium (one ticker), Flow Tide (the index
// and mega-cap set the put/call recorder reads) and the Contract chart (one contract). The rows are the
// contract_vol_5m table (server/contractVolume.ts): for each contract and five-minute step, the contracts added
// since the previous read (`vol`), the premium of those contracts (`prem`: contracts added x last price at each read
// x 100), and the quote and last price at the step's last read. Each step takes one side from the one side rule
// (shared/printSide.ts, the rule behind server/flow.ts classifyAggressor): its last trade against its quote.
//
// "Net" premium = premium at the ask minus premium at the bid, for calls and for puts apart. Premium whose step
// sat between the bid and the ask, or had no quote or no last price, is unclassified and is kept apart, never
// folded into either side. Volume already traded when a contract was first recorded that day (its `baseline`) has
// no timing and no side: it is counted in contracts as "before first read", never as premium.
//
// The record keeps about ten sessions, so the longest view is 5D; nothing older is read.

import { printSide, PRINT_SIDE_RULE, type PrintSide } from "./printSide";
import { fullDate, fullDates } from "./fullDate";
import { etTimeLabel } from "./etTime";

/** Sessions of the record read at most (server/contractVolume.ts KEEP_DAYS). */
export const SESSIONS_KEPT = 10;
export type PremiumRange = "1D" | "5D";
export const RANGE_SESSIONS: Record<PremiumRange, number> = { "1D": 1, "5D": 5 };
/** Chart step per range: the record's own five minutes for one session, half hours across five. */
export const RANGE_BUCKET_MS: Record<PremiumRange, number> = { "1D": 5 * 60_000, "5D": 30 * 60_000 };
/** Flow Tide reads the expiries the put/call recorder reads (server/flow.ts FLOW_DTE): 0 to 7 calendar days. */
export const TIDE_MAX_DTE = 7;

/** One row of contract_vol_5m, as read for the sums. */
export interface PremiumRow {
  day: string;
  occ: string;
  /** Start of the five-minute step, epoch ms. */
  step: number;
  symbol: string;
  expiry: string;
  strike: number;
  side: "C" | "P";
  /** Contracts added in the step. */
  vol: number;
  /** Contracts already traded when first recorded today (no timing, no side). */
  baseline: number;
  /** Premium of the contracts added, dollars. 0 when no last price was read. */
  prem: number;
  last: number | null;
  bid: number | null;
  ask: number | null;
  oi?: number | null;
}

/** Premium by side, dollars. */
export interface SideSums { ask: number; bid: number; between: number; noquote: number }

/** The running sums at the end of one chart step (t = the step's start, epoch ms). */
export interface PremiumPoint {
  t: number;
  day: string;
  /** Running premium at the ask minus at the bid, calls. */
  netCall: number;
  netPut: number;
  /** Running premium between the bid and ask or without a quote, calls and puts. */
  unclassified: number;
}

export interface PremiumCoverage {
  /** Distinct contracts in the record for the window. */
  contracts: number;
  expiries: number;
  firstExpiry: string | null;
  lastExpiry: string | null;
  lowStrike: number | null;
  highStrike: number | null;
  /** Underlyings with rows in the window. */
  symbols: string[];
}

export interface PremiumTotals {
  call: SideSums;
  put: SideSums;
  netCall: number;
  netPut: number;
  /** All timed premium (both sides, between, no quote). */
  total: number;
  /** Premium at the ask or at the bid. */
  classified: number;
  unclassified: number;
  /** classified / total, 0-100; null when no premium was added. */
  classifiedPct: number | null;
  /** n: contract steps with contracts added. */
  steps: number;
  /** Of those, steps that took a side (at ask or at bid). */
  classifiedSteps: number;
  /** Contracts added in steps with no last price: no premium could be put on them. */
  unpricedContracts: number;
  /** Contracts already traded when each contract was first recorded that day: no timing, no side. */
  beforeFirstRead: { calls: number; puts: number };
}

export interface PremiumSession extends PremiumTotals {
  day: string;
  /** The first and last step recorded that day (step starts, epoch ms). */
  firstStepMs: number | null;
  lastStepMs: number | null;
  coverage: PremiumCoverage;
  points: PremiumPoint[];
}

export interface PremiumRollup extends PremiumTotals {
  range: PremiumRange;
  bucketMs: number;
  /** The sessions summed, oldest first (up to 1 or 5 of the latest the record holds). */
  sessions: PremiumSession[];
  /** Distinct sessions the record holds for these rows, at most SESSIONS_KEPT. */
  sessionsAvailable: number;
  coverage: PremiumCoverage;
  /** Running sums across the sessions in the range, oldest first. For 1D, the one session's. */
  points: PremiumPoint[];
}

const emptySides = (): SideSums => ({ ask: 0, bid: 0, between: 0, noquote: 0 });
const addSides = (a: SideSums, b: SideSums): SideSums => ({ ask: a.ask + b.ask, bid: a.bid + b.bid, between: a.between + b.between, noquote: a.noquote + b.noquote });

function emptyTotals(): PremiumTotals {
  return { call: emptySides(), put: emptySides(), netCall: 0, netPut: 0, total: 0, classified: 0, unclassified: 0, classifiedPct: null, steps: 0, classifiedSteps: 0, unpricedContracts: 0, beforeFirstRead: { calls: 0, puts: 0 } };
}

function finish(t: PremiumTotals): PremiumTotals {
  t.netCall = t.call.ask - t.call.bid;
  t.netPut = t.put.ask - t.put.bid;
  t.classified = t.call.ask + t.call.bid + t.put.ask + t.put.bid;
  t.unclassified = t.call.between + t.call.noquote + t.put.between + t.put.noquote;
  t.total = t.classified + t.unclassified;
  t.classifiedPct = t.total > 0 ? (t.classified / t.total) * 100 : null;
  return t;
}

/** "2026-12-11" plus n calendar days. */
export function addCalendarDays(day: string, n: number): string {
  const ms = Date.parse(`${day}T12:00:00Z`);
  return Number.isFinite(ms) ? new Date(ms + n * 86_400_000).toISOString().slice(0, 10) : day;
}

/** Rows whose contract expires within `maxDte` calendar days of the row's own session. */
export function withinDte(rows: readonly PremiumRow[], maxDte: number): PremiumRow[] {
  return rows.filter((r) => r.expiry >= r.day && r.expiry <= addCalendarDays(r.day, maxDte));
}

/** The latest sessions the rows hold, newest first, at most SESSIONS_KEPT (the record's limit). */
export function sessionsHeld(rows: readonly PremiumRow[]): string[] {
  return [...new Set(rows.map((r) => r.day))].sort().reverse().slice(0, SESSIONS_KEPT);
}

/** The side one stored step takes (the one rule). */
export function stepSide(r: Pick<PremiumRow, "bid" | "ask" | "last">): PrintSide {
  return printSide(r);
}

// ── Aggregates: the sums the server reads from SQL (server/netPremium.ts) and the rows path below share ─────
//
// One group of the record per session, five-minute step, call or put, and side of the step's last trade. The
// server computes these in SQL with PRINT_SIDE_SQL (the same rule as printSide, pinned by a test that runs both on
// many inputs) and keeps finished sessions' groups, so a request reads only the newest steps; the unit tests and the
// demo edition build them from rows with aggregateRows. Every figure the cards show comes from these groups.

export interface PremiumAgg {
  day: string;
  /** Start of the five-minute step, epoch ms. */
  step: number;
  side: "C" | "P";
  ps: PrintSide;
  /** Premium of the contracts added in these rows' steps (rows with contracts added only). */
  prem: number;
  /** Rows with contracts added (n). */
  steps: number;
  /** Contracts added with no last price. */
  unpriced: number;
  /** Contracts already traded when first recorded (no timing, no side). */
  baseline: number;
}

/** Per-session coverage parts, merged across sessions by union. */
export interface CoveragePart { occs: Set<string>; expiries: Set<string>; symbols: Set<string>; lo: number; hi: number }

/**
 * printSide (shared/printSide.ts) as an SQL expression over the columns bid, ask and last. Same tests, same order,
 * same arithmetic (IEEE doubles in both): tests/quant/net-premium.test.ts runs both over many inputs.
 */
export const PRINT_SIDE_SQL = `CASE
  WHEN bid IS NULL OR ask IS NULL OR last IS NULL OR NOT (ask > 0) OR NOT (ask >= bid) OR NOT (last > 0) THEN 'noquote'
  WHEN last >= ask - MAX(0.01, 0.02 * MAX(0, ask - bid)) THEN 'ask'
  WHEN last <= bid + MAX(0.01, 0.02 * MAX(0, ask - bid)) THEN 'bid'
  WHEN last > (bid + ask) / 2 + MAX(0.01, 0.02 * MAX(0, ask - bid)) THEN 'ask'
  WHEN last < (bid + ask) / 2 - MAX(0.01, 0.02 * MAX(0, ask - bid)) THEN 'bid'
  ELSE 'between' END`;

/** The SQL select list that builds PremiumAgg groups (GROUP BY day, step, side, ps); the rows path is aggregateRows. */
export const PREMIUM_AGG_SQL = `day, step, side, ${PRINT_SIDE_SQL} AS ps,
  SUM(CASE WHEN vol > 0 AND prem > 0 THEN prem ELSE 0 END) AS prem,
  SUM(CASE WHEN vol > 0 THEN 1 ELSE 0 END) AS steps,
  SUM(CASE WHEN vol > 0 AND (last IS NULL OR last <= 0) THEN vol ELSE 0 END) AS unpriced,
  SUM(CASE WHEN baseline > 0 THEN baseline ELSE 0 END) AS baseline`;

/** The same groups from rows, in TypeScript (demo sample, tests). */
export function aggregateRows(rows: readonly PremiumRow[]): PremiumAgg[] {
  const by = new Map<string, PremiumAgg>();
  for (const r of rows) {
    const ps = stepSide(r);
    const k = `${r.day}|${r.step}|${r.side}|${ps}`;
    const a = by.get(k) ?? { day: r.day, step: r.step, side: r.side, ps, prem: 0, steps: 0, unpriced: 0, baseline: 0 };
    if (r.baseline > 0) a.baseline += r.baseline;
    if (r.vol > 0) {
      a.steps++;
      if (Number.isFinite(r.prem) && r.prem > 0) a.prem += r.prem;
      if (!(r.last != null && r.last > 0)) a.unpriced += r.vol;
    }
    by.set(k, a);
  }
  return [...by.values()];
}

export function emptyCoverage(): CoveragePart { return { occs: new Set(), expiries: new Set(), symbols: new Set(), lo: Infinity, hi: -Infinity }; }
export function addToCoverage(c: CoveragePart, r: { occ: string; expiry: string; strike: number; symbol: string }): void {
  c.occs.add(r.occ); c.expiries.add(r.expiry); c.symbols.add(r.symbol);
  if (Number.isFinite(r.strike)) { if (r.strike < c.lo) c.lo = r.strike; if (r.strike > c.hi) c.hi = r.strike; }
}
export function mergeCoverage(parts: readonly CoveragePart[]): CoveragePart {
  const c = emptyCoverage();
  for (const p of parts) {
    for (const x of p.occs) c.occs.add(x);
    for (const x of p.expiries) c.expiries.add(x);
    for (const x of p.symbols) c.symbols.add(x);
    if (p.lo < c.lo) c.lo = p.lo;
    if (p.hi > c.hi) c.hi = p.hi;
  }
  return c;
}
export function coverageFromPart(c: CoveragePart): PremiumCoverage {
  const e = [...c.expiries].sort();
  return { contracts: c.occs.size, expiries: e.length, firstExpiry: e[0] ?? null, lastExpiry: e[e.length - 1] ?? null,
    lowStrike: Number.isFinite(c.lo) ? c.lo : null, highStrike: Number.isFinite(c.hi) ? c.hi : null, symbols: [...c.symbols].sort() };
}

/** One session's sums and running points from its groups, bucketed by `bucketMs`. `start` carries running sums in from earlier sessions (5D). */
export function sumSessionAgg(day: string, aggs: readonly PremiumAgg[], coverage: CoveragePart, bucketMs: number, start: { netCall: number; netPut: number; unclassified: number } = { netCall: 0, netPut: 0, unclassified: 0 }): PremiumSession {
  const t = emptyTotals();
  const mine = aggs.filter((a) => a.day === day).slice().sort((a, b) => a.step - b.step);
  const buckets = new Map<number, { dCall: number; dPut: number; dUn: number }>();
  let first = Infinity, lastStep = -Infinity;
  for (const a of mine) {
    if (a.step < first) first = a.step;
    if (a.step > lastStep) lastStep = a.step;
    if (a.baseline > 0) { if (a.side === "C") t.beforeFirstRead.calls += a.baseline; else t.beforeFirstRead.puts += a.baseline; }
    if (!(a.steps > 0)) continue;
    t.steps += a.steps;
    t.unpricedContracts += a.unpriced;
    if (a.ps === "ask" || a.ps === "bid") t.classifiedSteps += a.steps;
    (a.side === "C" ? t.call : t.put)[a.ps] += a.prem;
    const k = Math.floor(a.step / bucketMs) * bucketMs;
    const b = buckets.get(k) ?? { dCall: 0, dPut: 0, dUn: 0 };
    if (a.ps === "between" || a.ps === "noquote") b.dUn += a.prem;
    else if (a.side === "C") b.dCall += a.ps === "ask" ? a.prem : -a.prem;
    else b.dPut += a.ps === "ask" ? a.prem : -a.prem;
    buckets.set(k, b);
  }
  finish(t);
  const points: PremiumPoint[] = [];
  let nc = start.netCall, np = start.netPut, un = start.unclassified;
  for (const k of [...buckets.keys()].sort((a, b) => a - b)) {
    const b = buckets.get(k)!;
    nc += b.dCall; np += b.dPut; un += b.dUn;
    points.push({ t: k, day, netCall: nc, netPut: np, unclassified: un });
  }
  return { ...t, day, firstStepMs: Number.isFinite(first) ? first : null, lastStepMs: Number.isFinite(lastStep) ? lastStep : null, coverage: coverageFromPart(coverage), points };
}

/**
 * The sums over the latest 1 (1D) or 5 (5D) of `held` sessions (newest first, at most SESSIONS_KEPT), from their
 * groups and coverage. Running sums carry across sessions in 5D.
 */
export function rollupFromAggs(held: readonly string[], byDay: ReadonlyMap<string, { aggs: readonly PremiumAgg[]; coverage: CoveragePart }>, range: PremiumRange): PremiumRollup {
  const bucketMs = RANGE_BUCKET_MS[range];
  const kept = held.slice(0, SESSIONS_KEPT);
  const days = kept.slice(0, RANGE_SESSIONS[range]).reverse();
  const sessions: PremiumSession[] = [];
  let carry = { netCall: 0, netPut: 0, unclassified: 0 };
  for (const d of days) {
    const part = byDay.get(d) ?? { aggs: [], coverage: emptyCoverage() };
    const s = sumSessionAgg(d, part.aggs, part.coverage, bucketMs, range === "5D" ? carry : undefined);
    sessions.push(s);
    const lp = s.points[s.points.length - 1];
    if (lp) carry = { netCall: lp.netCall, netPut: lp.netPut, unclassified: lp.unclassified };
  }
  const t = emptyTotals();
  for (const s of sessions) {
    t.call = addSides(t.call, s.call); t.put = addSides(t.put, s.put);
    t.steps += s.steps; t.classifiedSteps += s.classifiedSteps; t.unpricedContracts += s.unpricedContracts;
    t.beforeFirstRead.calls += s.beforeFirstRead.calls; t.beforeFirstRead.puts += s.beforeFirstRead.puts;
  }
  finish(t);
  const coverage = coverageFromPart(mergeCoverage(days.map((d) => byDay.get(d)?.coverage ?? emptyCoverage())));
  return { ...t, range, bucketMs, sessions, sessionsAvailable: kept.length, coverage, points: sessions.flatMap((s) => s.points) };
}

/** Rows to the per-session groups and coverage that rollupFromAggs reads. */
export function partsFromRows(rows: readonly PremiumRow[]): Map<string, { aggs: PremiumAgg[]; coverage: CoveragePart }> {
  const out = new Map<string, { aggs: PremiumAgg[]; coverage: CoveragePart }>();
  const byDay = new Map<string, PremiumRow[]>();
  for (const r of rows) { const a = byDay.get(r.day) ?? []; a.push(r); byDay.set(r.day, a); }
  for (const [d, rs] of byDay) {
    const cov = emptyCoverage();
    for (const r of rs) addToCoverage(cov, r);
    out.set(d, { aggs: aggregateRows(rs), coverage: cov });
  }
  return out;
}

/** One session's sums from rows (the same path as the server's groups). */
export function sumSession(day: string, rows: readonly PremiumRow[], bucketMs: number, start?: { netCall: number; netPut: number; unclassified: number }): PremiumSession {
  const part = partsFromRows(rows.filter((r) => r.day === day)).get(day) ?? { aggs: [], coverage: emptyCoverage() };
  return sumSessionAgg(day, part.aggs, part.coverage, bucketMs, start);
}

/** The sums over the latest 1 (1D) or 5 (5D) sessions the rows hold, of the SESSIONS_KEPT newest. Rows of older sessions are not read. */
export function premiumRollup(rows: readonly PremiumRow[], range: PremiumRange): PremiumRollup {
  return rollupFromAggs(sessionsHeld(rows), partsFromRows(rows), range);
}

// ── One contract's chart, from the same rows ──────────────────────────────

export interface StoredBar {
  ts: number;
  timeLabel: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  /** Contracts added at the ask (field name kept for the chart component). */
  buyVol: number;
  /** Contracts added at the bid. */
  sellVol: number;
  betweenVol: number;
  noQuoteVol: number;
  totalVol: number;
  bidLow: number | null;
  askHigh: number | null;
  oi: number | null;
  premium: number;
}

/** One contract's rows (one session) into chart bars of `bucketMs` (a multiple of five minutes). */
export function contractBars(rows: readonly PremiumRow[], bucketMs: number, label: (ms: number) => string): { bars: StoredBar[]; baseline: number; premium: number; atAsk: number; atBid: number; between: number; noQuote: number; steps: number } {
  const sorted = rows.slice().sort((a, b) => a.step - b.step);
  const byBucket = new Map<number, PremiumRow[]>();
  let baseline = 0;
  for (const r of sorted) {
    baseline += r.baseline > 0 ? r.baseline : 0;
    const k = Math.floor(r.step / bucketMs) * bucketMs;
    const a = byBucket.get(k) ?? [];
    a.push(r); byBucket.set(k, a);
  }
  const bars: StoredBar[] = [];
  let premium = 0, atAsk = 0, atBid = 0, between = 0, noQuote = 0, steps = 0;
  for (const k of [...byBucket.keys()].sort((a, b) => a - b)) {
    const g = byBucket.get(k)!;
    const prices = g.map((r) => r.last).filter((x): x is number => x != null && x > 0);
    const bids = g.map((r) => r.bid).filter((x): x is number => x != null && x > 0);
    const asks = g.map((r) => r.ask).filter((x): x is number => x != null && x > 0);
    let buyVol = 0, sellVol = 0, betweenVol = 0, noQuoteVol = 0, totalVol = 0, prem = 0;
    let oi: number | null = null;
    for (const r of g) {
      if (r.oi != null) oi = r.oi;
      if (!(r.vol > 0)) continue;
      steps++;
      totalVol += r.vol;
      prem += r.prem > 0 ? r.prem : 0;
      const s = stepSide(r);
      if (s === "ask") buyVol += r.vol; else if (s === "bid") sellVol += r.vol; else if (s === "between") betweenVol += r.vol; else noQuoteVol += r.vol;
    }
    premium += prem; atAsk += buyVol; atBid += sellVol; between += betweenVol; noQuote += noQuoteVol;
    bars.push({ ts: k, timeLabel: label(k), open: prices[0] ?? null, high: prices.length ? Math.max(...prices) : null, low: prices.length ? Math.min(...prices) : null,
      close: prices.length ? prices[prices.length - 1] : null, buyVol, sellVol, betweenVol, noQuoteVol, totalVol,
      bidLow: bids.length ? Math.min(...bids) : null, askHigh: asks.length ? Math.max(...asks) : null, oi, premium: prem });
  }
  return { bars, baseline, premium, atAsk, atBid, between, noQuote, steps };
}

// ── Replies (server/netPremium.ts) ──────────────────────────────────────

export type PremiumState = "ok" | "none" | "not_read";

export type PremiumFreshness = "live" | "stale" | "earlier_session" | "closed";

export interface NetPremiumResponse {
  kind: "ticker" | "tide";
  /** The ticker as stored (wire symbol: "$SPX"), or null for Flow Tide. */
  symbol: string | null;
  /** The underlyings summed. */
  symbols: string[];
  range: PremiumRange;
  /** ok: premium was added; none: contracts were recorded but nothing added since their first read; not_read: no record. */
  state: PremiumState;
  freshness: PremiumFreshness | null;
  sample: boolean;
  reason: string | null;
  /** The latest chain read recorded for these symbols (this process), else the start of the newest step. */
  lastReadMs: number | null;
  /** "read": a chain read this process recorded; "step_start": only the newest step's start is known (after a restart). */
  lastReadKind?: "read" | "step_start" | null;
  asOfMs: number;
  rollup: PremiumRollup | null;
  /** Flow Tide: symbols of the set with no record in the latest session summed. */
  missing: string[];
  /** Flow Tide: expiries kept, in calendar days from each session (null: every expiry recorded). */
  maxDte: number | null;
  /** The underlying whose price line the chart draws (Schwab bars, /api/ohlc). */
  priceSymbol: string;
  /** Flow Tide: each ticker's own net call and net put premium over the same sessions (which names drive the tide). */
  bySymbol?: Array<{ symbol: string; netCall: number; netPut: number; total: number }>;
  /** Flow Tide: which set was summed ("mag7": the seven alone, on the Mag 7 board); absent for the market set. */
  set?: "market" | "mag7";
}

export interface StoredContract {
  occ: string; expiry: string; strike: number; side: "C" | "P"; volume: number; baseline: number; premium: number; lastStepMs: number;
  /** Open interest at the session's last read that carried it (the Contract chart picker); absent on older servers. */
  oi?: number | null;
  /** Share of the timed contracts at the ask (shared/printSide.ts), 0..1, with the contracts it is of. */
  askShare?: number | null;
  sided?: number;
}

/** At-ask share of a contract's steps: contracts whose step sat at the ask, over every timed contract. */
export function askShareOf(rows: ReadonlyArray<{ vol: number; last: number | null; bid: number | null; ask: number | null }>): { askShare: number | null; sided: number } {
  let ask = 0, all = 0;
  for (const r of rows) {
    if (!(r.vol > 0)) continue;
    all += r.vol;
    if (printSide({ bid: r.bid, ask: r.ask, last: r.last }) === "ask") ask += r.vol;
  }
  return { askShare: all > 0 ? ask / all : null, sided: all };
}

export interface StoredContractsResponse {
  symbol: string; day: string | null; state: "ok" | "not_read"; sample: boolean; contracts: StoredContract[]; total: number; reason: string | null;
  /** Every expiry the session's record holds, soonest first, with its contract count (absent on older servers). */
  expiries?: Array<{ expiry: string; contracts: number }>;
  /** The expiry the list was narrowed to; null for the busiest of every expiry. */
  expiry?: string | null;
}

/**
 * Why a stored contract's chart has no volume bars, in plain words (owner review, Dec 20, 2026, R-C15). The record
 * times only the contracts added between two reads of the chain; what had traded before the contract's first read
 * that day has no time and is not drawn. Null when bars were timed.
 */
export function noTimedVolumeLine(c: Pick<StoredChartResponse, "state" | "baseline" | "day">): string | null {
  if (c.state !== "none") return null;
  const day = c.day ? fullDate(c.day) : "that session";
  return c.baseline > 0
    ? `No volume timed: ${c.baseline.toLocaleString("en-US")} contracts had traded before the first read on ${day}, and none were added after it.`
    : `No volume timed: no contracts were added after the first read on ${day}.`;
}

/** A contract whose expiry has passed (before `today`, a New York date), for the picker's "expired" mark (R-C7). */
export const contractExpired = (expiry: string, today: string): boolean => expiry < today;

/** What the contract chart is and is not, said once (R-C15: "is it exact?"). */
export const CONTRACT_CHART_EXACT =
  "How exact this is: the volume bars are exact counts of contracts added between two reads of Schwab's chain, in five-minute steps. The side of each step (at the ask, at the bid) is an estimate from its last trade. The price line is one last price per step, so a step's high and low are not known. Volume traded before the contract's first read that day has no time and is not drawn.";

export interface StoredChartResponse {
  key: string; occ: string; symbol: string | null; expiry: string | null; strike: number | null; side: "C" | "P" | null;
  day: string | null; bucketMs: number; bars: StoredBar[]; firstTs: number | null; lastTs: number | null;
  state: "ok" | "none" | "not_read"; sample: boolean; source: "stored";
  baseline: number; premium: number; atAsk: number; atBid: number; between: number; noQuote: number; steps: number;
  last: number | null; bid: number | null; ask: number | null; oi: number | null; reason: string | null;
}

// ── Words (shared by the cards, their Details and Copy for AI) ─────────────

/** "$12.4M", "-$3.1M", "+$950K" with a sign for net figures. */
export function usdShort(v: number | null | undefined, signed = false): string {
  if (v == null || !Number.isFinite(v)) return "n/a";
  const a = Math.abs(v);
  const s = v < 0 ? "-" : signed && v > 0 ? "+" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
  return `${s}$${Math.round(a)}`;
}

const n0 = (n: number) => Math.round(n).toLocaleString("en-US");

/** "classified 82% of $95.2M (n=1,204 steps)"; "no premium added" when nothing was. */
export function classifiedLine(t: Pick<PremiumTotals, "classifiedPct" | "total" | "steps">): string {
  if (t.classifiedPct == null || t.steps === 0) return `no premium added (n=${n0(t.steps)} steps)`;
  return `classified ${Math.round(t.classifiedPct)}% of ${usdShort(t.total)} (n=${n0(t.steps)} steps)`;
}

/** The lines for Details and Copy for AI: how the sums are made, what they cover and what they leave out. */
export function methodLines(): string[] {
  return [
    "Source: the terminal's own five-minute record of each option contract's volume (contract_vol_5m), built from the Schwab option chains the server reads. No other source.",
    "Premium of a step: contracts added since the previous read, times the last price at each read, times 100.",
    "Net premium: premium at the ask minus premium at the bid, for calls and for puts apart. It is an estimate: each step is given the side of its last trade against the quote at that read, so one trade stands for the whole step.",
    "Unclassified: premium whose step traded between the bid and ask, or had no quote or no last price. It is shown apart, never added to either side.",
    "Before first read: contracts already traded when a contract was first recorded that day. The record keeps a contract only once it has traded 250 contracts that day, so this also holds what traded before it reached 250. It has no timing and no side, and is counted in contracts, never as premium.",
    `The record keeps about ${SESSIONS_KEPT} sessions, so the longest view is 5D (the latest five sessions it holds).`,
    "Contracts are counted only while their chain is read: a ticker whose chain nobody reads that day is not read, never zero.",
  ];
}

// ── The cards' words (Net premium and Flow Tide), one place for the face, Details and Copy for AI ─────

const MONTH_DAY = (iso: string) => fullDate(iso).replace(/, \d{4}$/, "");

/** "Dec 11, 2026" for one session; "5 sessions, Dec 7 to Dec 11, 2026" for several. */
export function sessionsLabel(r: Pick<PremiumRollup, "sessions">): string {
  const s = r.sessions;
  if (!s.length) return "";
  if (s.length === 1) return fullDate(s[0].day);
  const a = s[0].day, b = s[s.length - 1].day;
  return `${s.length} sessions, ${a.slice(0, 4) === b.slice(0, 4) ? MONTH_DAY(a) : fullDate(a)} to ${fullDate(b)}`;
}

/** The state chip: live, stale, today not read, closed, not read, nothing added, or sample. */
export function premiumChip(r: Pick<NetPremiumResponse, "state" | "freshness" | "sample" | "lastReadMs" | "rollup"> & { lastReadKind?: NetPremiumResponse["lastReadKind"] }): { text: string; tone: "live" | "stale" | "quiet" | "bad" | "sample" } {
  if (r.state === "not_read") return { text: "not read", tone: "bad" };
  const when = r.rollup ? sessionsLabel(r.rollup) : "";
  if (r.sample) return { text: `sample data · ${when}`, tone: "sample" };
  const read = r.lastReadMs != null ? etTimeLabel(r.lastReadMs) : "";
  const nothing = r.state === "none" ? " · nothing added" : "";
  switch (r.freshness) {
    // After a restart only the newest step's start is known: the chip says "step from", never "read".
    case "live": return { text: r.lastReadKind === "step_start" ? `live · step from ${read}${nothing}` : `live · read ${read}${nothing}`, tone: "live" };
    case "stale": return { text: r.lastReadKind === "step_start" ? `stale · last step from ${read}${nothing}` : `stale · last read ${read}${nothing}`, tone: "stale" };
    case "earlier_session": return { text: `today not read · ${when}${nothing}`, tone: "stale" };
    default: return { text: `closed · ${when}${nothing}`, tone: "quiet" };
  }
}

const sidesLine = (name: string, s: SideSums) => `${name}: at the ask ${usdShort(s.ask)}, at the bid ${usdShort(s.bid)}, between ${usdShort(s.between)}, no quote or no last price ${usdShort(s.noquote)}.`;

/** Every line the card's Details and Copy for AI hold. */
export function premiumDetailLines(r: NetPremiumResponse, tideSet: readonly string[] = []): string[] {
  const who = r.kind === "tide" ? "Flow Tide" : `Net premium for ${r.symbol}`;
  const out: string[] = [];
  if (r.sample) out.push("Sample data: made-up contract steps for the demo edition, summed by the same code as the live record. Not real trades.");
  if (r.state === "not_read") out.push(`Not read: ${r.reason ?? "no contract record"}. This is not zero premium.`);
  const t = r.rollup;
  if (t) {
    out.push(`${who}, ${sessionsLabel(t)}: net call ${usdShort(t.netCall, true)}, net put ${usdShort(t.netPut, true)} (premium at the ask minus premium at the bid). An estimate.`);
    out.push(sidesLine("Calls", t.call), sidesLine("Puts", t.put));
    out.push(t.classifiedPct == null
      ? `No premium was added after the first read (n=${t.steps.toLocaleString("en-US")} contract steps).`
      : `Classified: ${Math.round(t.classifiedPct)}% of ${usdShort(t.total)} of premium was classified (n=${t.steps.toLocaleString("en-US")} contract steps, ${t.classifiedSteps.toLocaleString("en-US")} of them at the ask or the bid).`);
    out.push(`Unclassified: ${usdShort(t.unclassified)}, kept apart from both sides.`);
    out.push(`Before first read: ${(t.beforeFirstRead.calls + t.beforeFirstRead.puts).toLocaleString("en-US")} contracts (calls ${t.beforeFirstRead.calls.toLocaleString("en-US")}, puts ${t.beforeFirstRead.puts.toLocaleString("en-US")}): no timing, no side, not counted as premium.`);
    if (t.unpricedContracts > 0) out.push(`Contracts added with no last price: ${t.unpricedContracts.toLocaleString("en-US")} (no premium put on them).`);
    const c = t.coverage;
    out.push(`Coverage: ${c.contracts.toLocaleString("en-US")} contracts, ${c.expiries} expiries${c.firstExpiry ? ` from ${fullDate(c.firstExpiry)} to ${fullDate(c.lastExpiry!)}` : ""}${c.lowStrike != null ? `, strikes ${c.lowStrike} to ${c.highStrike}` : ""}.`);
    for (const s of t.sessions) out.push(`${fullDate(s.day)}: first step (starts ${s.firstStepMs != null ? etTimeLabel(s.firstStepMs) : "n/a"}), last step (starts ${s.lastStepMs != null ? etTimeLabel(s.lastStepMs) : "n/a"}), net call ${usdShort(s.netCall, true)}, net put ${usdShort(s.netPut, true)}, ${classifiedLine(s)}.`);
    out.push(`Sessions in the record: ${t.sessionsAvailable} of at most ${SESSIONS_KEPT}${t.sessions.length ? `; summed here: ${fullDates(t.sessions.map((s) => s.day))}` : ""}.`);
  }
  if (r.kind === "tide") {
    out.push(`Tickers summed: ${tideSet.join(", ") || r.symbols.join(", ")}: the put/call recorder's set (server/flow.ts), VIX left out as in its aggregates; SPX is not in the set.`);
    if (r.missing.length) out.push(`Not in the latest session (not read): ${r.missing.join(", ")}.`);
    out.push(`Expiries: 0 to ${r.maxDte ?? TIDE_MAX_DTE} calendar days from each session, the window the recorder reads, so the coverage holds through the day.`);
    out.push("Step spacing: when nobody has a flow panel open, the recorder reads this set every 10 minutes of the session (SPY and QQQ also every 5 minutes, by the option-activity collector); steps are finer while someone views them.");
  } else {
    out.push("Step spacing: as often as the server reads this ticker's chain. SPY, SPX and QQQ every 5 minutes (the option-activity collector); IWM and the seven largest stocks every 10 minutes (the put/call recorder); any other ticker only while someone has it open.");
  }
  out.push("Times are the starts of five-minute steps: a step starting 9:30 AM ET holds what was read from 9:30 to 9:35 AM ET.");
  if (r.lastReadKind === "step_start") out.push("Read time: the server restarted or added nothing since, so the time shown is the start of the newest step, not the time of the last read.");
  out.push(`Price line: ${r.priceSymbol} from Schwab bars (5-minute in 1D, 30-minute in 5D).`);
  out.push(PRINT_SIDE_RULE, ...methodLines());
  return out;
}
