// shared/protocols.ts
//
// THE PROTOCOL BOOK: if-then rules for the index, each with a trigger a machine can check, the outcome
// the rule's author states for it, the price that cancels it, and a structure TYPE. Versioned: changing a
// threshold bumps PROTOCOL_BOOK_VERSION so the record of one version never mixes with another's.
//
// The starter book below is the owner's own description of how he reads the tape (2026-11-18), turned into
// thresholds. Every threshold is hand-set and none has been tested: the record starts at zero. A protocol
// that arms is a stated condition that was met, logged and graded later against 1-minute bars. It is not a
// forecast, it carries no odds, and the desk places no orders.
//
// Pure: the server feeds it the level board (shared/levelBoard.ts), the day's bars and the calendar.

import type { BoardLevel, IntraBar } from "./levelBoard";

export const PROTOCOL_BOOK_VERSION = "2026.11.18-1";
/** Graded events a protocol needs before it stops being labelled untested. */
export const PROTOCOL_MIN_GRADED = 30;

export interface ProtocolRules {
  /** SPX counts as at the wall within this fraction of the price. */
  atLevelPct: number;
  /** No protocol arms inside this many minutes before a tier-1 release, or this many after. */
  newsBeforeMin: number;
  newsAfterMin: number;
  /** No protocol arms in the first / last minutes of the session. notAfterMin is at least the longest horizon, so every horizon ends inside the session. */
  notBeforeMin: number;
  notAfterMin: number;
  wallRejection: { expectPts: number; cancelPts: number; horizonMin: number };
  sweepReclaim: { minSweepPts: number; maxSweepPts: number; lookbackMin: number; expectPts: number; horizonMin: number };
}

export const PROTOCOL_RULES: ProtocolRules = {
  atLevelPct: 0.001,
  newsBeforeMin: 30, newsAfterMin: 15,
  notBeforeMin: 15, notAfterMin: 90,
  wallRejection: { expectPts: 20, cancelPts: 10, horizonMin: 90 },
  sweepReclaim: { minSweepPts: 2, maxSweepPts: 10, lookbackMin: 20, expectPts: 15, horizonMin: 90 },
};

export type ProtocolId = "wall_rejection" | "sweep_reclaim" | "news_window";

export interface ProtocolDef {
  id: ProtocolId;
  name: string;
  /** The trigger in words, with the thresholds in it. */
  trigger: string;
  expected: string;
  cancel: string;
  /** A type of structure, never a contract or a size. */
  structure: string;
  /** false: armed times are counted but nothing is graded (there is no price behaviour to grade). */
  graded: boolean;
  /** Level keys whose touch this protocol watches (for the level-hit log). */
  watches: string[];
}

/** Support levels a sweep can run under. */
// The range lows (l20, lAll) are left out on purpose: adding a level a rule watches is a rule change and needs a new book version.
export const SWEEP_LEVEL_KEYS = ["pdl", "orl", "magnetBelow", "s1", "pwl", "straddleLow"];

export function protocolBook(r: ProtocolRules = PROTOCOL_RULES): ProtocolDef[] {
  return [
    {
      id: "wall_rejection",
      name: "At the wall above, VIX firm, tech lagging",
      trigger: `SPX within ${(r.atLevelPct * 100).toFixed(1)}% of the wall above, with VIX firm on the day and tech lagging the market.`,
      expected: `The rule's author looks for SPX to trade ${r.wallRejection.expectPts} points below the armed price within ${r.wallRejection.horizonMin} minutes. Untested.`,
      cancel: `SPX trades ${r.wallRejection.cancelPts} points above the wall first.`,
      structure: "bearish, defined risk",
      graded: true,
      watches: ["wallAbove"],
    },
    {
      id: "sweep_reclaim",
      name: "Sweep under a level and reclaim",
      trigger: `Within the last ${r.sweepReclaim.lookbackMin} minutes of completed bars SPX traded ${r.sweepReclaim.minSweepPts} to ${r.sweepReclaim.maxSweepPts} points under a support level and the latest completed bar closed back above it.`,
      expected: `The rule's author looks for SPX to trade ${r.sweepReclaim.expectPts} points above the armed price within ${r.sweepReclaim.horizonMin} minutes. Untested.`,
      cancel: "SPX trades at or below the low of the sweep first.",
      structure: "bullish, defined risk",
      graded: true,
      watches: SWEEP_LEVEL_KEYS,
    },
    {
      id: "news_window",
      name: "News window",
      trigger: `A tier-1 release (CPI, NFP, PCE, FOMC) is within ${r.newsBeforeMin} minutes ahead or ${r.newsAfterMin} minutes behind.`,
      expected: "No price behaviour is stated. While this is armed the other protocols do not arm.",
      cancel: `${r.newsAfterMin} minutes after the release.`,
      structure: "none: this rule only holds the other two",
      graded: false,
      watches: [],
    },
  ];
}

export interface ProtocolCtx {
  nowMs: number;
  sessionOpen: boolean;
  minutesSinceOpen: number | null;
  minutesToClose: number | null;
  spx: number | null;
  /** The index's board levels (merged keys such as "pdl+s1" are matched by part). */
  levels: BoardLevel[];
  tech: "leading" | "lagging" | "in line" | "unknown";
  vix: "firm" | "soft" | "flat" | "unknown";
  calendarKnown: boolean;
  minutesToTier1: number | null;
  minutesSinceTier1: number | null;
  /** Today's index bars, oldest first (1 or 5 minute). */
  bars: IntraBar[];
  /** State of the option map the wall comes from; anything but "ok" leaves the wall unread. */
  optionsState?: "ok" | "stale" | "unavailable";
}

/** met: true / false, or null when the input was not read (never treated as met). */
export interface Condition { name: string; met: boolean | null; detail: string }

export interface ProtocolEval {
  id: ProtocolId;
  armed: boolean;
  conditions: Condition[];
  direction: "up" | "down" | null;
  /** Price when armed, the level it armed on, and the two prices the grader watches. */
  entry: number | null;
  level: BoardLevel | null;
  expectPrice: number | null;
  cancelPrice: number | null;
  horizonMin: number | null;
}

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const hasKey = (l: BoardLevel, key: string) => l.key.split("+").includes(key);
const k = (n: number) => Math.round(n).toLocaleString("en-US");

function newsCondition(c: ProtocolCtx, r: ProtocolRules): { inWindow: boolean | null; detail: string } {
  if (!c.calendarKnown) return { inWindow: null, detail: "the release calendar's validity has passed: not read" };
  const ahead = fin(c.minutesToTier1) && c.minutesToTier1 <= r.newsBeforeMin;
  const behind = fin(c.minutesSinceTier1) && c.minutesSinceTier1 <= r.newsAfterMin;
  if (ahead) return { inWindow: true, detail: `a tier-1 release is ${c.minutesToTier1} minutes ahead` };
  if (behind) return { inWindow: true, detail: `a tier-1 release was ${c.minutesSinceTier1} minutes ago` };
  return { inWindow: false, detail: fin(c.minutesToTier1) ? `next tier-1 release in ${c.minutesToTier1} minutes` : "no tier-1 release ahead on the calendar" };
}

function sessionCondition(c: ProtocolCtx, r: ProtocolRules): Condition {
  if (!c.sessionOpen || !fin(c.minutesSinceOpen) || !fin(c.minutesToClose)) return { name: "session window", met: false, detail: "the regular session is not open" };
  const okWin = c.minutesSinceOpen >= r.notBeforeMin && c.minutesToClose >= r.notAfterMin;
  return { name: "session window", met: okWin, detail: okWin ? `${Math.round(c.minutesSinceOpen)} minutes after the open` : `outside the window (not in the first ${r.notBeforeMin} or last ${r.notAfterMin} minutes)` };
}

function blank(id: ProtocolId, conditions: Condition[]): ProtocolEval {
  return { id, armed: false, conditions, direction: null, entry: null, level: null, expectPrice: null, cancelPrice: null, horizonMin: null };
}
const allMet = (cs: Condition[]) => cs.every((x) => x.met === true);

export function evalWallRejection(c: ProtocolCtx, r: ProtocolRules = PROTOCOL_RULES): ProtocolEval {
  const wall = c.optionsState && c.optionsState !== "ok" ? null : c.levels.find((l) => hasKey(l, "wallAbove")) ?? null;
  const news = newsCondition(c, r);
  const at = fin(c.spx) && wall ? Math.abs(c.spx - wall.price) <= c.spx * r.atLevelPct : null;
  const conditions: Condition[] = [
    { name: "SPX at the wall above", met: !fin(c.spx) || !wall ? null : at, detail: !fin(c.spx) ? "no SPX price read" : c.optionsState && c.optionsState !== "ok" ? `option map ${c.optionsState}: wall not read` : !wall ? "no wall above on the option map" : `SPX ${k(c.spx)}, wall ${k(wall.price)} (${Math.abs(c.spx - wall.price).toFixed(1)} points away)` },
    { name: "VIX firm", met: c.vix === "unknown" ? null : c.vix === "firm", detail: `VIX is ${c.vix === "unknown" ? "not read" : c.vix} on the day` },
    { name: "tech lagging", met: c.tech === "unknown" ? null : c.tech === "lagging", detail: `tech is ${c.tech === "unknown" ? "not read" : c.tech}` },
    { name: "no tier-1 release near", met: news.inWindow == null ? null : !news.inWindow, detail: news.detail },
    sessionCondition(c, r),
  ];
  if (!allMet(conditions) || !fin(c.spx) || !wall) return blank("wall_rejection", conditions);
  return {
    id: "wall_rejection", armed: true, conditions, direction: "down", entry: c.spx, level: wall,
    expectPrice: c.spx - r.wallRejection.expectPts, cancelPrice: wall.price + r.wallRejection.cancelPts, horizonMin: r.wallRejection.horizonMin,
  };
}

/** Bar length in ms inferred from the spacing of the bars (default five minutes). */
function barMsOf(bars: IntraBar[]): number {
  let best = Infinity;
  const sorted = bars.slice().sort((a, b) => a.t - b.t);
  for (let i = 1; i < sorted.length; i++) { const d = sorted[i].t - sorted[i - 1].t; if (d > 0 && d < best) best = d; }
  return Number.isFinite(best) ? best : 5 * 60_000;
}

/** Completed bars inside the lookback, oldest first. A bar still forming at nowMs is left out: its close is a live print. */
export function completedRecent(c: Pick<ProtocolCtx, "bars" | "nowMs">, r: ProtocolRules = PROTOCOL_RULES): IntraBar[] {
  const ms = barMsOf(c.bars);
  const from = c.nowMs - r.sweepReclaim.lookbackMin * 60_000;
  return c.bars.filter((b) => b.t >= from && b.t + ms <= c.nowMs).sort((a, b) => a.t - b.t);
}

/** The highest qualifying sweep in the lookback: a support level, the low under it, and the reclaim close. */
export function findSweep(c: Pick<ProtocolCtx, "bars" | "levels" | "nowMs">, r: ProtocolRules = PROTOCOL_RULES): { level: BoardLevel; low: number; close: number } | null {
  const recent = completedRecent(c, r);
  if (recent.length < 2) return null;
  const last = recent[recent.length - 1];
  const low = Math.min(...recent.map((b) => b.low));
  let best: { level: BoardLevel; low: number; close: number } | null = null;
  for (const l of c.levels) {
    if (!SWEEP_LEVEL_KEYS.some((key) => hasKey(l, key))) continue;
    const under = l.price - low;
    if (under < r.sweepReclaim.minSweepPts || under > r.sweepReclaim.maxSweepPts) continue;
    if (!(last.close > l.price)) continue;
    // The sweep must have started from above the level inside the window, not from a session already under it.
    if (!(recent[0].open > l.price || recent.some((b) => b.high > l.price && b.t < last.t))) continue;
    if (!best || l.price > best.level.price) best = { level: l, low, close: last.close };
  }
  return best;
}

export function evalSweepReclaim(c: ProtocolCtx, r: ProtocolRules = PROTOCOL_RULES): ProtocolEval {
  const news = newsCondition(c, r);
  const current = completedRecent(c, r).length >= 2;
  const sweep = current ? findSweep(c, r) : null;
  const conditions: Condition[] = [
    { name: "sweep under a support level and reclaim", met: !current ? null : !!sweep, detail: !c.bars.length ? "no index bars read today" : !current ? `fewer than two completed bars in the last ${r.sweepReclaim.lookbackMin} minutes: bars not current` : sweep ? `traded to ${k(sweep.low)}, ${(sweep.level.price - sweep.low).toFixed(1)} points under ${k(sweep.level.price)} (${sweep.level.label}), last completed close ${k(sweep.close)}` : `no sweep of ${r.sweepReclaim.minSweepPts} to ${r.sweepReclaim.maxSweepPts} points under a support level in the last ${r.sweepReclaim.lookbackMin} minutes` },
    // The reclaim close can be minutes old: the live price has to still be above the level.
    { name: "SPX above the level now", met: !fin(c.spx) || !sweep ? null : c.spx > sweep.level.price, detail: !fin(c.spx) ? "no live SPX price read" : !sweep ? "no sweep to compare with" : `SPX ${k(c.spx)} against ${k(sweep.level.price)}` },
    { name: "no tier-1 release near", met: news.inWindow == null ? null : !news.inWindow, detail: news.detail },
    sessionCondition(c, r),
  ];
  if (!allMet(conditions) || !sweep) return blank("sweep_reclaim", conditions);
  return {
    id: "sweep_reclaim", armed: true, conditions, direction: "up", entry: sweep.close, level: sweep.level,
    expectPrice: sweep.close + r.sweepReclaim.expectPts, cancelPrice: sweep.low, horizonMin: r.sweepReclaim.horizonMin,
  };
}

export function evalNewsWindow(c: ProtocolCtx, r: ProtocolRules = PROTOCOL_RULES): ProtocolEval {
  const news = newsCondition(c, r);
  const conditions: Condition[] = [{ name: "tier-1 release near", met: news.inWindow, detail: news.detail }];
  return { ...blank("news_window", conditions), armed: news.inWindow === true };
}

export function evalProtocols(c: ProtocolCtx, r: ProtocolRules = PROTOCOL_RULES): ProtocolEval[] {
  return [evalWallRejection(c, r), evalSweepReclaim(c, r), evalNewsWindow(c, r)];
}

export type ProtocolOutcome = "expected" | "cancelled" | "neither" | "open" | "ungraded";
export interface ProtocolGrade { status: ProtocolOutcome; at: number | null; reason: string | null; barsUsed: number }

/**
 * Replay 1-minute bars after the protocol armed. "expected": the rule's outcome price traded before the
 * cancel price. "cancelled": the cancel price traded first, or both inside one bar (the order inside a bar
 * is unknown, so it is counted against the protocol). "neither": the bars run to the end of the horizon with
 * neither. Bars at or before the arm time, and bars that open at or after the horizon's end, are ignored.
 * Bars that stop short of the horizon leave it "open": a feed that is behind is not evidence of "neither".
 */
export function gradeProtocol(e: { direction: "up" | "down"; expectPrice: number; cancelPrice: number; armedAt: number; horizonMin: number }, bars: IntraBar[], nowMs: number): ProtocolGrade {
  const end = e.armedAt + e.horizonMin * 60_000;
  const seq = bars.filter((b) => b.t > e.armedAt && b.t < end).sort((a, b) => a.t - b.t);
  if (!seq.length) return { status: nowMs < end ? "open" : "ungraded", at: null, reason: nowMs < end ? "horizon still open" : "no bars after the arm time", barsUsed: 0 };
  for (const b of seq) {
    const hitExpect = e.direction === "down" ? b.low <= e.expectPrice : b.high >= e.expectPrice;
    const hitCancel = e.direction === "down" ? b.high >= e.cancelPrice : b.low <= e.cancelPrice;
    if (hitCancel) return { status: "cancelled", at: b.t, reason: hitExpect ? "both prices inside one bar: counted as cancelled" : null, barsUsed: seq.length };
    if (hitExpect) return { status: "expected", at: b.t, reason: null, barsUsed: seq.length };
  }
  const last = seq[seq.length - 1];
  if (last.t < end - 2 * 60_000) return { status: "open", at: null, reason: nowMs < end ? "horizon still open" : "bars do not reach the end of the horizon yet", barsUsed: seq.length };
  return { status: "neither", at: last.t, reason: "neither price traded inside the horizon", barsUsed: seq.length };
}

export interface ProtocolRecord { armed: number; expected: number; cancelled: number; neither: number; open: number; ungraded: number; graded: number; tested: boolean; text: string }
/** Counts only. No rate is formed: a share of a handful of events would read as odds. */
export function protocolRecord(statuses: string[], graded: boolean): ProtocolRecord {
  const n = (s: string) => statuses.filter((x) => x === s).length;
  const expected = n("expected"), cancelled = n("cancelled"), neither = n("neither"), open = n("open"), ungraded = n("ungraded");
  const g = expected + cancelled + neither;
  const armed = statuses.length;
  const tail = `${open ? `; ${open} open` : ""}${ungraded ? `; ${ungraded} could not be graded` : ""}`;
  const text = !graded ? `armed ${armed} time${armed === 1 ? "" : "s"}; not graded (no price behaviour is stated)`
    : g === 0 ? `untested: 0 graded${tail}`
    : `${g} graded: ${expected} reached the rule's outcome price, ${cancelled} cancelled, ${neither} neither${tail}${g < PROTOCOL_MIN_GRADED ? `. Too few to judge (under ${PROTOCOL_MIN_GRADED}).` : "."}`;
  return { armed, expected, cancelled, neither, open, ungraded, graded: g, tested: graded && g >= PROTOCOL_MIN_GRADED, text };
}

export interface LevelHit { key: string; label: string; price: number; direction: "up" | "down" }
/**
 * Levels the price crossed between two reads (prev on one side, cur on or past the other). Only a level that
 * sat at the same price at BOTH reads counts: an option landmark or a joined line that moved between reads
 * would otherwise log a cross through a price where nothing sat a minute earlier.
 */
export function levelHits(prev: number | null | undefined, cur: number | null | undefined, levels: BoardLevel[], prevLevels: BoardLevel[] = levels): LevelHit[] {
  if (!fin(prev) || !fin(cur) || prev === cur) return [];
  const before = new Map(prevLevels.map((l) => [l.key, l.price] as const));
  const out: LevelHit[] = [];
  for (const l of levels) {
    if (!fin(l.price)) continue;
    const was = before.get(l.key);
    if (!fin(was) || Math.abs(was - l.price) > 1e-6) continue;
    if (prev < l.price && cur >= l.price) out.push({ key: l.key, label: l.label, price: l.price, direction: "up" });
    else if (prev > l.price && cur <= l.price) out.push({ key: l.key, label: l.label, price: l.price, direction: "down" });
  }
  return out;
}

/**
 * The index's level lines a rule or the crossings log may read. With a current option map: every line. With
 * any other map state: the lines merged without option landmarks, so no landmark from an old map reaches a
 * rule, not even inside a merged line named for its other member, and a calendar level that shared a line
 * with a landmark is still there at its own price.
 */
export function boardLevelsForRules<T extends { key: string }>(all: T[], withoutOptions: T[] | undefined, optionsState: string | undefined): T[] {
  if (optionsState === "ok") return all;
  if (withoutOptions) return withoutOptions;
  // No option-free list was given: drop every line that holds a landmark (a calendar level merged into one goes with it).
  return all.filter((l) => !l.key.split("+").some((k) => (OPTION_LEVEL_KEYS as readonly string[]).includes(k)));
}

/** Option landmark keys: a board line whose key holds one of these is an option line. */
export const OPTION_LEVEL_KEYS = ["pin", "wallAbove", "magnetBelow", "flip", "straddleHigh", "straddleLow"] as const;
export interface ContextRow {
  at: number; session: string;
  /** The index price the rules saw: null when its quote was not live. */
  spx: number | null;
  optionsState: string;
  /** The board lines that hold an option landmark, exactly as the rules saw them: merged key and merged price. */
  optionLines: Array<{ key: string; price: number }>;
  /** Tech and VIX as the rules saw them: "unknown" when a quote behind them was not live. */
  tech: string; vix: string;
  calendarKnown: boolean; minutesToTier1: number | null; minutesSinceTier1: number | null;
  minutesSinceOpen: number | null; minutesToClose: number | null;
  /** What sat behind the gated reads, for a later replay at other thresholds: day changes and quote states. */
  raw: { qqqPct: number | null; spyPct: number | null; vixPct: number | null; quotes: Record<string, string>; optionsAsOfMs: number | null };
}
/**
 * One row of the context log: what the rules were given at one evaluation, taken from the same ProtocolCtx
 * the evaluator received (the gated tech and VIX reads, the merged level lines, the calendar fields), so a
 * later replay of a rule that reads option levels starts from what the live rule saw and not from a
 * reconstruction. The price-only inputs (calendar levels, bars) are not repeated: they are rebuilt from
 * stored bars. Written at every evaluation, in session.
 */
export function contextRow(ctx: ProtocolCtx, session: string, raw: ContextRow["raw"]): ContextRow {
  const isOption = (key: string) => key.split("+").some((k) => (OPTION_LEVEL_KEYS as readonly string[]).includes(k));
  return {
    at: ctx.nowMs, session, spx: ctx.spx, optionsState: ctx.optionsState ?? "unavailable",
    optionLines: ctx.levels.filter((l) => isOption(l.key) && Number.isFinite(l.price)).map((l) => ({ key: l.key, price: l.price })),
    tech: ctx.tech, vix: ctx.vix,
    calendarKnown: ctx.calendarKnown, minutesToTier1: ctx.minutesToTier1, minutesSinceTier1: ctx.minutesSinceTier1,
    minutesSinceOpen: ctx.minutesSinceOpen, minutesToClose: ctx.minutesToClose, raw,
  };
}

/** Crossings of one level by one ticker this close together are shown as one line. */
export const HIT_JOIN_MIN = 10;
export interface HitRow { id?: number; at: number; symbol: string; levelKey: string; label: string; levelPrice: number; direction: string; price: number }
export interface HitLine extends HitRow { /** Storage id of the newest crossing in the line: unlike `id` and `firstAt` it does not depend on how far back the rows were read. */ lastId?: number; count: number; firstAt: number; /** true: older crossings of this run may lie before the rows read, so the count is a floor and firstAt is not its start. */ fromBefore: boolean }
/**
 * A price sitting on a level crosses it again and again; each crossing is true, and a screen of them hides the
 * other levels. Crossings of the same level by the same ticker, each within HIT_JOIN_MIN minutes of the one
 * before, become one line: the count, the first and last time, and the last crossing's direction and price.
 * Every row given is counted. `cutAtMs`: pass the time of the oldest row when the rows are only the newest
 * part of the log; a run that starts within the join window of that cut may continue before it, and is
 * marked `fromBefore` so its count is shown as a floor. Newest line first.
 */
export function joinHits(rows: HitRow[], joinMin: number = HIT_JOIN_MIN, cutAtMs: number | null = null): HitLine[] {
  const asc = rows.slice().sort((a, b) => a.at - b.at || (a.id ?? 0) - (b.id ?? 0));
  const open = new Map<string, HitLine>();
  const out: HitLine[] = [];
  for (const r of asc) {
    const id = `${r.symbol}|${r.levelKey}|${r.levelPrice}`;
    const cur = open.get(id);
    if (cur && r.at - cur.at <= joinMin * 60_000) {
      cur.count += 1; cur.at = r.at; cur.direction = r.direction; cur.price = r.price; cur.lastId = r.id;
    } else {
      const line: HitLine = { ...r, lastId: r.id, count: 1, firstAt: r.at, fromBefore: cutAtMs != null && r.at - cutAtMs <= joinMin * 60_000 };
      open.set(id, line); out.push(line);
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/**
 * The crossings worth a line on the card's face (master list T4: about 35 lines a session, mostly the VIX crossing its
 * open). A line matters when a rule watches it, when it holds an option landmark, or when it is a high or low of the
 * prior day, week or month or of the longer range. Opens, closes, pivots and today's own ranges are crossed on most
 * days: they stay in the log, one tap away. Every line is in exactly one list and nothing is dropped. A line a rule
 * watches is always on the face, however many newer lines there are; the others that matter fill what is left of `max`.
 */
const HIT_FACE_KEYS: readonly string[] = [...OPTION_LEVEL_KEYS, "pdh", "pdl", "pwh", "pwl", "pmh", "pml", "h20", "l20", "hAll", "lAll"];
/** This many lines on the face; more only when rules watch more than this many. */
export const HIT_FACE_MAX = 6;
export function hitMatters(h: { levelKey?: string; watchedBy?: readonly string[] }): boolean {
  if ((h.watchedBy?.length ?? 0) > 0) return true;
  return (h.levelKey ?? "").split("+").some((k) => HIT_FACE_KEYS.includes(k));
}
export function splitHits<T extends { levelKey?: string; watchedBy?: readonly string[] }>(hits: readonly T[], max: number = HIT_FACE_MAX): { face: T[]; rest: T[] } {
  const watched = (h: T) => (h.watchedBy?.length ?? 0) > 0;
  let room = Math.max(0, max - hits.filter(watched).length);
  const face: T[] = [], rest: T[] = [];
  // One pass, so each list keeps the log's order (newest first).
  for (const h of hits) (watched(h) || (hitMatters(h) && room-- > 0) ? face : rest).push(h);
  return { face, rest };
}

/** Names of the protocols that watch a level (matched by any part of a merged key). */
export function protocolsWatching(levelKey: string, book: ProtocolDef[] = protocolBook()): string[] {
  const parts = levelKey.split("+");
  return book.filter((p) => p.watches.some((w) => parts.includes(w))).map((p) => p.name);
}
