// Net premium over longer time frames, and what price did after the call and put gap narrowed or widened. Pure.
// (Owner review, Dec 20, 2026, R-C16.)
//
// The five-minute contract record keeps about ten sessions (shared/netPremium.ts SESSIONS_KEPT), so nothing older can
// be summed from it. Each finished session's sums are therefore kept as one small row per ticker (server/
// premiumHistory.ts), from the day this shipped on: 1M, 3M and 1Y are drawn from those rows. There is no backfill:
// a longer view holds only the sessions kept so far, and says how many.
//
// The gap rule, stated: a session's gap is its net call premium minus its net put premium, in dollars. The gap
// "widened" when its size (ignoring the sign) is above the average size of the sessions before it (up to
// GAP_LOOKBACK of them inside GAP_WINDOW_DAYS, at least GAP_MIN_PRIOR); "narrowed" when below. The record then lists the
// next trading day's close against that session's close, and only when that next trading day is itself kept.
// A session recorded for only part of the day holds only part of the day's premium: under FULL_SESSION_PCT of the
// session covered it is drawn, but it is left out of the averages and gets no label, and the card says how many were.
// Counts with their n; no rate is called a finding under GAP_MIN_N.

import { fullDate } from "./fullDate";
import { nextTradingDay } from "./exchangeCalendar";

export type HistoryRange = "1M" | "3M" | "1Y";
export const HISTORY_RANGES: readonly HistoryRange[] = ["1M", "3M", "1Y"];
/** Trading sessions each longer view asks for. */
export const HISTORY_SESSIONS: Readonly<Record<HistoryRange, number>> = { "1M": 21, "3M": 63, "1Y": 252 };
export const HISTORY_RANGE_WORDS: Readonly<Record<HistoryRange, string>> = { "1M": "one month", "3M": "three months", "1Y": "one year" };
export const isHistoryRange = (v: unknown): v is HistoryRange => v === "1M" || v === "3M" || v === "1Y";

/** Sessions the gap is measured against, and the fewest needed before a session is labelled. */
export const GAP_LOOKBACK = 10;
export const GAP_MIN_PRIOR = 3;
/** Calendar days back a session may be and still count toward "usual": weeks-old sessions say nothing about it. */
export const GAP_WINDOW_DAYS = 30;
/** A session counts as recorded in full from this share of it covered (hand-set), and a pause longer than MAX_STEP_GAP_MIN is a hole. */
export const FULL_SESSION_PCT = 85;
export const MAX_STEP_GAP_MIN = 30;
const STEP_MS = 5 * 60_000;

/** The share of a session (0-100) its recorded steps cover: every pause over MAX_STEP_GAP_MIN, the start and the end included, is not covered. */
export function sessionCoveredPct(steps: readonly number[], openMs: number, closeMs: number): number {
  const s = [...new Set(steps)].filter((t) => t >= openMs - STEP_MS && t < closeMs).sort((a, b) => a - b);
  if (!s.length || !(closeMs > openMs)) return 0;
  let holes = 0, at = openMs;
  for (const t of [...s, closeMs]) { const gap = Math.max(0, t - at); if (gap > MAX_STEP_GAP_MIN * 60_000) holes += gap; at = Math.max(at, Math.min(closeMs, t + STEP_MS)); }
  return Math.max(0, Math.min(100, 100 * (1 - holes / (closeMs - openMs))));
}
/** Under this many graded sessions the record is counts only and says "too few to read". */
export const GAP_MIN_N = 20;

/** One finished session's sums for one ticker. */
export interface PremiumDay {
  day: string;
  netCall: number;
  netPut: number;
  /** All timed premium that session. */
  total: number;
  /** Share of it at the ask or the bid, 0-100; null when none was added. */
  classifiedPct: number | null;
  /** Contract steps summed (n). */
  steps: number;
  /** The underlying's regular-session close (Schwab daily bar); null when not read. */
  close: number | null;
  /** The first and last recorded step (step starts, epoch ms) and the share of the session covered, 0-100. */
  firstMs: number | null;
  lastMs: number | null;
  coveredPct: number;
}
export const fullSession = (d: Pick<PremiumDay, "coveredPct">): boolean => d.coveredPct >= FULL_SESSION_PCT;

export type GapLabel = "narrowed" | "widened";
export interface GapRow {
  day: string;
  label: GapLabel;
  /** |net call - net put| that session, and the average of the sessions before it. */
  gap: number;
  usual: number;
  /** The next session and its close against this session's close, percent; null until both closes are read. */
  nextDay: string | null;
  nextPct: number | null;
  /** graded; waiting: no later session is kept yet; not_kept: later ones are, the next trading day is not; no_close. */
  next: "graded" | "waiting" | "not_kept" | "no_close";
}

export interface GapTally { n: number; up: number; down: number; flat: number; avgPct: number | null }
export interface GapRecord {
  rows: GapRow[];
  narrowed: GapTally;
  widened: GapTally;
  /** Labelled sessions waiting for the next session or a close, and those whose next trading day was never kept. */
  pending: number;
  notKept: number;
  /** Sessions recorded only in part: drawn, but in no average and with no label. */
  partial: number;
}

const gapOf = (d: PremiumDay) => Math.abs(d.netCall - d.netPut);

/** The gap record over `days` (any order; sorted here). */
export function gapRecord(days: readonly PremiumDay[]): GapRecord {
  const s = days.slice().sort((a, b) => a.day.localeCompare(b.day));
  const rows: GapRow[] = [];
  const full = s.filter(fullSession);
  for (const d of full) {
    const since = new Date(Date.parse(`${d.day}T12:00:00Z`) - GAP_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
    const prior = full.filter((x) => x.day < d.day && x.day >= since).slice(-GAP_LOOKBACK);
    if (prior.length < GAP_MIN_PRIOR) continue;
    const usual = prior.reduce((a, x) => a + gapOf(x), 0) / prior.length;
    const gap = gapOf(d);
    if (!(usual > 0) || gap === usual) continue;
    const later = s[s.indexOf(d) + 1];
    // Only the next trading day grades a session; a later kept row is not "the next session".
    const next = later && later.day === nextTradingDay(d.day) ? later : null;
    const pct = next && d.close != null && next.close != null && d.close > 0 ? ((next.close - d.close) / d.close) * 100 : null;
    rows.push({ day: d.day, label: gap > usual ? "widened" : "narrowed", gap, usual, nextDay: next?.day ?? null, nextPct: pct,
      next: pct != null ? "graded" : !later ? "waiting" : !next ? "not_kept" : "no_close" });
  }
  const tally = (label: GapLabel): GapTally => {
    const g = rows.filter((r) => r.label === label && r.nextPct != null);
    const up = g.filter((r) => (r.nextPct as number) > 0).length, down = g.filter((r) => (r.nextPct as number) < 0).length;
    return { n: g.length, up, down, flat: g.length - up - down, avgPct: g.length ? g.reduce((a, r) => a + (r.nextPct as number), 0) / g.length : null };
  };
  return { rows, narrowed: tally("narrowed"), widened: tally("widened"), pending: rows.filter((r) => r.next === "waiting" || r.next === "no_close").length,
    notKept: rows.filter((r) => r.next === "not_kept").length, partial: s.length - full.length };
}

const signedPct = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;

/** One tally in words: "Narrowed: the next session closed higher 3 times, lower 1 (n=4), average +0.42%." */
export function tallyLine(label: GapLabel, t: GapTally): string {
  const name = label === "narrowed" ? "Narrowed" : "Widened";
  if (t.n === 0) return `${name}: not read (no graded session yet, n=0).`;
  return `${name}: the next session closed higher ${t.up} time${t.up === 1 ? "" : "s"}, lower ${t.down}${t.flat ? `, unchanged ${t.flat}` : ""} (n=${t.n}), average ${signedPct(t.avgPct as number)}.`;
}

export type HistoryState = "ok" | "thin" | "not_read";
export interface PremiumHistoryView {
  symbol: string;
  range: HistoryRange;
  state: HistoryState;
  reason: string | null;
  sample: boolean;
  /** The sessions drawn, oldest first (at most the range's). */
  days: PremiumDay[];
  /** Sessions the view asks for, and how many are kept. */
  wanted: number;
  held: number;
  from: string | null;
  to: string | null;
  netCall: number;
  netPut: number;
  record: GapRecord;
  /** Kept sessions of this view's span left out because they were summed under an earlier side rule (shared/printSide.ts). */
  earlierRule?: number;
}

/** "3 left out: earlier rule." or "": five words, so the face line keeps to 20. Details says it in full. */
export const earlierRuleLine = (n: number | null | undefined): string => (n ? `${n} left out: earlier rule.` : "");

/** The longer view from the kept rows: the latest `wanted` sessions, their sums and the gap record. */
export function historyView(symbol: string, range: HistoryRange, all: readonly PremiumDay[], sample = false, reason: string | null = null, earlier: readonly string[] = []): PremiumHistoryView {
  const sorted = all.slice().sort((a, b) => a.day.localeCompare(b.day));
  const wanted = HISTORY_SESSIONS[range];
  // The span is the latest `wanted` kept sessions, those under the earlier rule included; they are then left out.
  const out = new Set(earlier.filter((d) => !sorted.some((x) => x.day === d)));
  const span = [...sorted.map((d) => d.day), ...out].sort().slice(-wanted);
  const earlierRule = span.filter((d) => out.has(d)).length;
  const days = sorted.filter((d) => span.includes(d.day));
  const record = gapRecord(days);
  const base = { symbol, range, sample, days, wanted, held: days.length, from: days[0]?.day ?? null, to: days[days.length - 1]?.day ?? null,
    netCall: days.reduce((a, d) => a + d.netCall, 0), netPut: days.reduce((a, d) => a + d.netPut, 0), record, earlierRule };
  if (!days.length) return { ...base, state: "not_read", reason: earlierRule ? `every kept session of ${symbol} was summed under an earlier side rule` : reason ?? `no finished session of ${symbol} has been kept yet` };
  if (days.length < wanted) return { ...base, state: "thin", reason: `${days.length} of ${wanted} sessions kept so far; the history began on ${fullDate(days[0].day)} and has no backfill` };
  return { ...base, state: "ok", reason: null };
}

/** The chip: "21 sessions" or "5 of 21 sessions". */
export function historyChip(v: Pick<PremiumHistoryView, "state" | "held" | "wanted">): string {
  if (v.state === "not_read") return "not read";
  return v.state === "ok" ? `${v.held} sessions` : `${v.held} of ${v.wanted} sessions`;
}

/** The face line under the chart, at most 20 words in every state. */
export function gapFaceLine(v: Pick<PremiumHistoryView, "record" | "state" | "earlierRule">): string {
  if (v.state === "not_read") return v.earlierRule ? `Not read. ${earlierRuleLine(v.earlierRule)}` : "Gap record: not read until a finished session is kept.";
  const { narrowed, widened, pending, partial } = v.record;
  const n = narrowed.n + widened.n;
  const old = earlierRuleLine(v.earlierRule);
  const cut = partial ? `${partial} partial day${partial === 1 ? "" : "s"} left out.` : "";
  if (n === 0) return [`Gap record: not read yet (n=0${pending ? `, ${pending} waiting` : ""}); it needs ${GAP_MIN_PRIOR + 2} full sessions.`, old || cut].filter(Boolean).join(" ");
  const part = (t: GapTally) => (t.n ? `${t.up} up, ${t.down} down (n=${t.n})` : "n=0");
  if (old) return [`Narrower gap: ${part(narrowed)}; wider: ${part(widened)}.`, n < GAP_MIN_N ? "Too few." : "", old].filter(Boolean).join(" ");
  return [`After a narrower gap: ${part(narrowed)}; wider: ${part(widened)}.`, n < GAP_MIN_N ? "Too few to read." : "", cut].filter(Boolean).join(" ");
}

/** Details and Copy for AI. */
export function historyDetailLines(v: PremiumHistoryView): string[] {
  const out: string[] = [];
  if (v.sample) out.push("Sample data: made-up sessions for the demo edition, summed by the same code as the live record. Not real trades.");
  if (v.state === "not_read") out.push(`Not read: ${v.reason}. This is not zero premium.`);
  else out.push(`Net premium for ${v.symbol}, ${HISTORY_RANGE_WORDS[v.range]} view: ${v.held} session${v.held === 1 ? "" : "s"}, ${fullDate(v.from!)} to ${fullDate(v.to!)}; net call ${money(v.netCall)}, net put ${money(v.netPut)} (each session's premium at the ask minus at the bid, added up). An estimate.`);
  if (v.earlierRule) out.push(`${v.earlierRule} kept session${v.earlierRule === 1 ? " is" : "s are"} left out of this view: ${v.earlierRule === 1 ? "it was" : "they were"} summed under an earlier side rule that put some trades on one- and two-cent quotes on the wrong side, and the five-minute record no longer holds ${v.earlierRule === 1 ? "it" : "them"}. Nothing was deleted.`);
  if (v.state === "thin") out.push(`Thin history: ${v.reason}. A longer view fills in one session a day.`);
  out.push(`How the history is kept: after each session ends, its sums from the five-minute contract record are saved as one row (net call, net put, premium added, share classified, steps) with the underlying's close from Schwab's daily bar. The five-minute record itself keeps about ten sessions.`);
  out.push(`Gap rule: a session's gap is the size of net call minus net put. It widened when above the average gap of the sessions before it (up to ${GAP_LOOKBACK} full sessions of the last ${GAP_WINDOW_DAYS} days, at least ${GAP_MIN_PRIOR}), narrowed when below. The next trading day's close is then compared with that session's close.`);
  out.push(tallyLine("narrowed", v.record.narrowed), tallyLine("widened", v.record.widened));
  if (v.record.pending) out.push(`${v.record.pending} labelled session${v.record.pending === 1 ? " is" : "s are"} waiting for the next close.`);
  if (v.record.notKept) out.push(`${v.record.notKept} labelled session${v.record.notKept === 1 ? " is" : "s are"} not graded: the next trading day was not kept, and a later one is not used in its place.`);
  if (v.record.partial) out.push(`${v.record.partial} session${v.record.partial === 1 ? " was" : "s were"} recorded only in part (under ${FULL_SESSION_PCT}% of the session, counting any pause over ${MAX_STEP_GAP_MIN} minutes as not covered): drawn on the chart, but left out of the averages and not labelled.`);
  if (v.record.narrowed.n + v.record.widened.n < GAP_MIN_N) out.push(`Under ${GAP_MIN_N} graded sessions these are counts, not a finding.`);
  for (const r of v.record.rows) out.push(`${fullDate(r.day)}: gap ${money(r.gap)} against a usual ${money(r.usual)}, ${r.label}; ${r.next === "graded" ? `next session ${fullDate(r.nextDay!)} closed ${signedPct(r.nextPct!)}` : r.next === "not_kept" ? "next session not kept" : r.next === "waiting" ? "next session not yet" : "a close is not read yet"}.`);
  for (const d of v.days) out.push(`${fullDate(d.day)}: net call ${money(d.netCall)}, net put ${money(d.netPut)}, premium added ${money(d.total)}${d.classifiedPct != null ? `, ${Math.round(d.classifiedPct)}% classified` : ""} (n=${d.steps.toLocaleString("en-US")} steps, ${Math.round(d.coveredPct)}% of the session recorded), close ${d.close != null ? d.close.toFixed(2) : "not read"}.`);
  out.push("The gap record describes what followed; it is not a forecast, and sessions close together are not independent tries.");
  return out;
}

function money(v: number): string {
  const a = Math.abs(v), s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`;
  return `${s}$${Math.round(a)}`;
}
