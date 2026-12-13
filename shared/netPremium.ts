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

function coverageOf(rows: readonly PremiumRow[]): PremiumCoverage {
  const occs = new Set<string>(), exps = new Set<string>(), syms = new Set<string>();
  let lo = Infinity, hi = -Infinity;
  for (const r of rows) {
    occs.add(r.occ); exps.add(r.expiry); syms.add(r.symbol);
    if (Number.isFinite(r.strike)) { if (r.strike < lo) lo = r.strike; if (r.strike > hi) hi = r.strike; }
  }
  const e = [...exps].sort();
  return { contracts: occs.size, expiries: e.length, firstExpiry: e[0] ?? null, lastExpiry: e[e.length - 1] ?? null,
    lowStrike: Number.isFinite(lo) ? lo : null, highStrike: Number.isFinite(hi) ? hi : null, symbols: [...syms].sort() };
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

/** One session's sums and its running points, bucketed by `bucketMs`. `start` carries running sums in from earlier sessions (5D). */
export function sumSession(day: string, rows: readonly PremiumRow[], bucketMs: number, start: { netCall: number; netPut: number; unclassified: number } = { netCall: 0, netPut: 0, unclassified: 0 }): PremiumSession {
  const t = emptyTotals();
  const mine = rows.filter((r) => r.day === day).slice().sort((a, b) => a.step - b.step);
  const buckets = new Map<number, { dCall: number; dPut: number; dUn: number }>();
  let first = Infinity, lastStep = -Infinity;
  for (const r of mine) {
    if (r.step < first) first = r.step;
    if (r.step > lastStep) lastStep = r.step;
    if (r.baseline > 0) { if (r.side === "C") t.beforeFirstRead.calls += r.baseline; else t.beforeFirstRead.puts += r.baseline; }
    if (!(r.vol > 0)) continue;
    t.steps++;
    const prem = Number.isFinite(r.prem) && r.prem > 0 ? r.prem : 0;
    if (!(r.last != null && r.last > 0)) t.unpricedContracts += r.vol;
    const s = stepSide(r);
    if (s === "ask" || s === "bid") t.classifiedSteps++;
    const sums = r.side === "C" ? t.call : t.put;
    sums[s] += prem;
    const k = Math.floor(r.step / bucketMs) * bucketMs;
    const b = buckets.get(k) ?? { dCall: 0, dPut: 0, dUn: 0 };
    const signed = s === "ask" ? prem : s === "bid" ? -prem : 0;
    if (s === "between" || s === "noquote") b.dUn += prem;
    else if (r.side === "C") b.dCall += signed; else b.dPut += signed;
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
  return { ...t, day, firstStepMs: Number.isFinite(first) ? first : null, lastStepMs: Number.isFinite(lastStep) ? lastStep : null, coverage: coverageOf(mine), points };
}

/**
 * The sums over the latest 1 (1D) or 5 (5D) sessions the rows hold, of the SESSIONS_KEPT newest. Running sums
 * carry across sessions in 5D. Rows of older sessions are not read.
 */
export function premiumRollup(rows: readonly PremiumRow[], range: PremiumRange): PremiumRollup {
  const bucketMs = RANGE_BUCKET_MS[range];
  const held = sessionsHeld(rows);
  const days = held.slice(0, RANGE_SESSIONS[range]).reverse();
  const keep = new Set(days);
  const inRange = rows.filter((r) => keep.has(r.day));
  const sessions: PremiumSession[] = [];
  let carry = { netCall: 0, netPut: 0, unclassified: 0 };
  for (const d of days) {
    const s = sumSession(d, inRange, bucketMs, range === "5D" ? carry : undefined);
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
  return { ...t, range, bucketMs, sessions, sessionsAvailable: held.length, coverage: coverageOf(inRange), points: sessions.flatMap((s) => s.points) };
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
  /** The latest chain read recorded for these symbols (this process), else the latest step. */
  lastReadMs: number | null;
  asOfMs: number;
  rollup: PremiumRollup | null;
  /** Flow Tide: symbols of the set with no record in the latest session summed. */
  missing: string[];
  /** Flow Tide: expiries kept, in calendar days from each session (null: every expiry recorded). */
  maxDte: number | null;
  /** The underlying whose price line the chart draws (Schwab bars, /api/ohlc). */
  priceSymbol: string;
}

export interface StoredContract { occ: string; expiry: string; strike: number; side: "C" | "P"; volume: number; baseline: number; premium: number; lastStepMs: number }

export interface StoredContractsResponse { symbol: string; day: string | null; state: "ok" | "not_read"; sample: boolean; contracts: StoredContract[]; total: number; reason: string | null }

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
export function premiumChip(r: Pick<NetPremiumResponse, "state" | "freshness" | "sample" | "lastReadMs" | "rollup">): { text: string; tone: "live" | "stale" | "quiet" | "bad" | "sample" } {
  if (r.state === "not_read") return { text: "not read", tone: "bad" };
  const when = r.rollup ? sessionsLabel(r.rollup) : "";
  if (r.sample) return { text: `sample data · ${when}`, tone: "sample" };
  const read = r.lastReadMs != null ? etTimeLabel(r.lastReadMs) : "";
  const nothing = r.state === "none" ? " · nothing added" : "";
  switch (r.freshness) {
    case "live": return { text: `live · read ${read}${nothing}`, tone: "live" };
    case "stale": return { text: `stale · last read ${read}${nothing}`, tone: "stale" };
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
    for (const s of t.sessions) out.push(`${fullDate(s.day)}: first read ${s.firstStepMs != null ? etTimeLabel(s.firstStepMs) : "n/a"}, last step ${s.lastStepMs != null ? etTimeLabel(s.lastStepMs) : "n/a"}, net call ${usdShort(s.netCall, true)}, net put ${usdShort(s.netPut, true)}, ${classifiedLine(s)}.`);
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
  out.push(`Price line: ${r.priceSymbol} from Schwab bars (5-minute in 1D, 30-minute in 5D).`);
  out.push(PRINT_SIDE_RULE, ...methodLines());
  return out;
}
