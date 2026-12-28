// shared/planGrading.ts
//
// The plan scorecard (owner, Sunday, December 13, 2026: "do what is best ... grade BOTH plans every Friday (for
// 0DTE, every session) with the same rules"). Every plan, ours (the Game plan saved at the start of its window) or
// pasted (shared/planParser.ts), is turned into one plain shape (PlanSpec) and graded by the same rules on the same
// bars once its window has closed. The rules and their numbers are in shared/gamePlanRules.ts. Pure.

import { GRADE_CRITERIA, HOLD_CLOSE_TOLERANCE, TOUCH_AWAY_PTS, type GradeCriterionId, type PlanView } from "./gamePlanRules";
import type { GamePlan } from "./gamePlan";
import type { OutsidePlanParsed } from "./planParser";

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** One plan in the shape the grades read. A null field is "not stated" and is not graded. */
export interface PlanSpec {
  source: "ours" | "outside";
  /** "Ours" for ours; the name he typed for a pasted plan. */
  name: string;
  /** The price the plan starts from: ours, the price at the save; pasted, its own prior close (else ours). */
  startPrice: number | null;
  hold: number | null;
  statedHigh: number | null;
  statedLow: number | null;
  /** A conditional close: graded on the branch its own hold line ended on. Ours states none. */
  /** `on`: the level the condition names, used for the branch when the plan states no hold line. */
  close: { ifHold: number | null; ifNot: number | null; on?: number | null } | null;
  inner: { lo: number; hi: number; odds: number | null } | null;
  outer: { lo: number; hi: number; odds: number | null } | null;
  breakout: { level: number; next: number | null } | null;
  breakdown: { level: number; next: number | null } | null;
  ladder: number[];
  /** Ours: where its level above and below were read, in the plan's own words, so a record can name them (shared/gamePlan.ts planWallNames). Not graded. */
  levelsFrom?: string | null;
}

export const OUR_NAME = "Ours";

/** Our saved Game plan as a spec. */
export function specOfOurPlan(p: GamePlan): PlanSpec {
  return {
    source: "ours", name: OUR_NAME, startPrice: p.spot, hold: p.hold?.price ?? null,
    statedHigh: p.pricedMove?.hi ?? null, statedLow: p.pricedMove?.lo ?? null, close: null,
    inner: p.bands ? { lo: p.bands.inner.lo, hi: p.bands.inner.hi, odds: p.bands.inner.coverage } : null,
    outer: p.bands ? { lo: p.bands.outer.lo, hi: p.bands.outer.hi, odds: p.bands.outer.coverage } : null,
    breakout: p.ceiling ? { level: p.ceiling.price, next: p.ceiling.next?.price ?? null } : null,
    breakdown: p.floor ? { level: p.floor.price, next: p.floor.next?.price ?? null } : null,
    ladder: [...p.ladders.up.map((r) => r.price), ...p.ladders.down.map((r) => r.price)],
    levelsFrom: p.levelsFrom ?? null,
  };
}

/** A pasted plan as a spec. Its ranges: the narrowest is the inner, the widest the outer. */
export function specOfOutsidePlan(name: string, p: OutsidePlanParsed, ourStart: number | null): PlanSpec {
  const rs = p.ranges.slice().sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo));
  return {
    source: "outside", name, startPrice: p.priorClose ?? ourStart, hold: p.hold,
    statedHigh: p.statedHigh?.price ?? p.upperMark ?? null, statedLow: p.statedLow?.price ?? null,
    close: p.close ? { ifHold: p.close.ifHold, ifNot: p.close.ifNot, on: p.close.on } : null,
    inner: rs[0] ? { ...rs[0] } : null, outer: rs.length > 1 ? { ...rs[rs.length - 1] } : null,
    breakout: p.breakout ? { level: p.breakout.level, next: p.breakout.next } : null,
    breakdown: p.breakdown ? { level: p.breakdown.level, next: p.breakdown.next } : null,
    ladder: [...p.upside, ...p.downside],
  };
}

/** The window's sessions, as graded. */
export interface WindowBar { date: string; open: number; high: number; low: number; close: number }
export interface WindowOutcome {
  bars: WindowBar[];
  high: number; low: number; close: number;
  /** "daily" (Schwab's daily bars), or "minute" (0DTE: the stored 1-minute bars from the minute after the save). */
  from: "daily" | "minute";
  note: string | null;
}

/** High, low and last close of the bars; null when there are none. */
export function outcomeOf(bars: readonly WindowBar[], from: WindowOutcome["from"] = "daily", note: string | null = null): WindowOutcome | null {
  const ok = bars.filter((b) => [b.open, b.high, b.low, b.close].every(fin) && b.high >= b.low).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!ok.length) return null;
  return { bars: ok, high: Math.max(...ok.map((b) => b.high)), low: Math.min(...ok.map((b) => b.low)), close: ok[ok.length - 1].close, from, note };
}

/** One criterion's grade. `mark` is yes / no, or null when the plan did not state it or it is not graded. */
export interface CriterionGrade {
  id: GradeCriterionId;
  stated: boolean;
  mark: boolean | null;
  /** Signed points (actual minus stated) for the distance criteria. */
  pts: number | null;
  pct: number | null;
  /** Counts for the ladder: levels reached of levels graded. */
  hits: number | null;
  of: number | null;
  /** Why it is not graded, when stated but not graded ("at the price", "the breakout level was not reached"). */
  why: string | null;
}
export type PlanGrade = Record<GradeCriterionId, CriterionGrade>;

const g = (id: GradeCriterionId, o: Partial<CriterionGrade> = {}): CriterionGrade => ({ id, stated: false, mark: null, pts: null, pct: null, hits: null, of: null, why: null, ...o });

/** Which side of a level the plan started on; null when it started within TOUCH_AWAY_PTS of it. */
export function startSide(level: number, start: number): "above" | "below" | null {
  if (Math.abs(start - level) < TOUCH_AWAY_PTS) return null;
  return level > start ? "above" : "below";
}

/** Did the window trade at the level from its side? (The level record's touch: the bar's range reaches it.) */
export function reached(level: number, start: number, o: WindowOutcome): boolean | null {
  const side = startSide(level, start);
  if (!side) return null;
  return side === "above" ? o.high >= level : o.low <= level;
}

/**
 * Hold line held: no daily close beyond it, on the far side from the start price, by more than HOLD_CLOSE_TOLERANCE of
 * the level. A plan that started on the level (within TOUCH_AWAY_PTS) has no far side and is not graded.
 */
export function holdHeld(hold: number, start: number, o: WindowOutcome): boolean | null {
  const side = Math.abs(start - hold) < TOUCH_AWAY_PTS ? null : start > hold ? "above" : "below";
  if (!side) return null;
  const tol = HOLD_CLOSE_TOLERANCE * hold;
  return !o.bars.some((b) => (side === "above" ? b.close < hold - tol : b.close > hold + tol));
}

/** Grade one plan on one window. Every criterion follows the same rule for every plan. */
export function gradePlan(spec: PlanSpec, o: WindowOutcome): PlanGrade {
  const start = spec.startPrice ?? o.bars[0]?.open ?? null;
  const out = Object.fromEntries(GRADE_CRITERIA.map((c) => [c.id, g(c.id)])) as PlanGrade;
  // Hold.
  let held: boolean | null = null;
  if (spec.hold != null) {
    held = start != null ? holdHeld(spec.hold, start, o) : null;
    out.hold = g("hold", { stated: true, mark: held, why: held == null ? "the plan started on its hold line" : null });
  }
  // Ranges.
  const inRange = (r: { lo: number; hi: number } | null) => (r ? o.close >= r.lo && o.close <= r.hi : null);
  if (spec.inner) out.close_inner = g("close_inner", { stated: true, mark: inRange(spec.inner) });
  if (spec.outer) out.close_outer = g("close_outer", { stated: true, mark: inRange(spec.outer) });
  // Distances.
  const dist = (id: GradeCriterionId, actual: number, stated: number | null) => {
    if (stated == null) return;
    const pts = actual - stated;
    out[id] = g(id, { stated: true, pts: +pts.toFixed(2), pct: +((pts / stated) * 100).toFixed(3) });
  };
  dist("high_err", o.high, spec.statedHigh);
  dist("low_err", o.low, spec.statedLow);
  if (spec.close) {
    // The branch follows the plan's own hold line; with none stated, the level its condition names.
    const branchLevel = spec.hold ?? spec.close.on ?? null;
    const branchHeld = spec.hold != null ? held : branchLevel != null && start != null ? holdHeld(branchLevel, start, o) : null;
    const branch = branchHeld == null ? null : branchHeld ? spec.close.ifHold : spec.close.ifNot;
    if (branch != null) dist("close_err", o.close, branch);
    else out.close_err = g("close_err", { stated: true, why: branchHeld == null ? "its hold line was not graded, so no branch applies" : "no close stated for the branch its hold line ended on" });
  }
  // Breakout and breakdown: reached, a daily close beyond, and the next level reached once it was.
  const brk = (lvl: { level: number; next: number | null } | null, id: "breakout" | "breakdown", nextId: "breakout_next" | "breakdown_next", dir: 1 | -1) => {
    if (!lvl) return;
    if (start == null) { out[id] = g(id, { stated: true, why: "no start price" }); return; }
    const r = reached(lvl.level, start, o);
    const closedBeyond = o.bars.some((b) => (dir === 1 ? b.close > lvl.level : b.close < lvl.level));
    out[id] = g(id, { stated: true, mark: r, why: r == null ? "the level was at the start price" : closedBeyond ? "a daily close beyond it" : null });
    if (lvl.next != null) {
      if (r !== true) out[nextId] = g(nextId, { stated: true, why: r == null ? "the level was at the start price" : "the level was not reached" });
      else out[nextId] = g(nextId, { stated: true, mark: dir === 1 ? o.high >= lvl.next : o.low <= lvl.next });
    }
  };
  brk(spec.breakout, "breakout", "breakout_next", 1);
  brk(spec.breakdown, "breakdown", "breakdown_next", -1);
  // Ladder.
  if (spec.ladder.length && start != null) {
    const uniq = [...new Set(spec.ladder.filter(fin))];
    const graded = uniq.map((l) => reached(l, start, o)).filter((x) => x != null) as boolean[];
    out.ladder = g("ladder", { stated: true, hits: graded.filter(Boolean).length, of: graded.length, why: graded.length < uniq.length ? `${uniq.length - graded.length} at the start price, not counted` : null });
  }
  return out;
}

/** "closed in the stated close" style marks as text for the AI and Details: "yes", "no", "not graded", "not stated". */
export function markWord(c: CriterionGrade | undefined): string {
  if (!c || !c.stated) return "not stated";
  if (c.id === "ladder") return c.of ? `${c.hits} of ${c.of}` : "not graded";
  if (c.pts != null) return `${c.pts >= 0 ? "+" : ""}${Math.round(c.pts)} pts (${c.pct != null ? `${c.pct >= 0 ? "+" : ""}${c.pct.toFixed(2)}%` : "n/a"})`;
  if (c.mark == null) return `not graded${c.why ? ` (${c.why})` : ""}`;
  return c.mark ? "yes" : "no";
}

// ── Running totals ─────────────────────────────────────────────────────────

export interface CriterionTotal { id: GradeCriterionId; yes: number; graded: number; /** Distances: the median of the absolute points, and n. */ medianAbsPts: number | null; hits: number; of: number }
export type PlanTotals = Record<GradeCriterionId, CriterionTotal>;

export function totalsOf(grades: readonly PlanGrade[]): PlanTotals {
  const out = {} as PlanTotals;
  for (const c of GRADE_CRITERIA) {
    const xs = grades.map((gr) => gr[c.id]).filter((x) => x && x.stated);
    const marks = xs.filter((x) => x.mark != null);
    const pts = xs.filter((x) => x.pts != null).map((x) => Math.abs(x.pts as number)).sort((a, b) => a - b);
    const med = pts.length ? (pts.length % 2 ? pts[(pts.length - 1) / 2] : (pts[pts.length / 2 - 1] + pts[pts.length / 2]) / 2) : null;
    out[c.id] = {
      id: c.id, yes: marks.filter((x) => x.mark).length, graded: c.id === "ladder" || ["high_err", "low_err", "close_err"].includes(c.id) ? pts.length || xs.filter((x) => x.of != null).length : marks.length,
      medianAbsPts: med, hits: xs.reduce((s, x) => s + (x.hits ?? 0), 0), of: xs.reduce((s, x) => s + (x.of ?? 0), 0),
    };
  }
  return out;
}

/** "5 of 8", "median 14 pts (n=6)", "31 of 90 levels": one total in words, always with its n. */
export function totalWords(t: CriterionTotal | undefined): string {
  if (!t) return "n=0";
  if (t.id === "ladder") return t.of ? `${t.hits} of ${t.of} levels` : "n=0";
  if (t.id === "high_err" || t.id === "low_err" || t.id === "close_err") return t.medianAbsPts != null ? `median ${Math.round(t.medianAbsPts)} pts (n=${t.graded})` : "n=0";
  return `${t.yes} of ${t.graded}`;
}

// ── Our past 0DTE plans, rebuilt from rows stored then ─────────────────────

/** A stored row with the time it was written. */
export interface StoredAt<T> { atMs: number; value: T }

/**
 * Our 0DTE plan for a past session from what was stored that morning only: the morning map (ceiling, floor, turning
 * point) and the morning priced move, each written by `latestMs`. Nothing written later is read. Returns null with
 * the reason when the session cannot be rebuilt honestly. Ladders are the pivots and prior-day high and low from
 * completed sessions before that day (the chart's daily levels); the unusual-volume areas and the odds bands were
 * not stored, so they are left out and said so.
 */
export function rebuildDailySpec(input: {
  date: string;
  latestMs: number;
  map: StoredAt<{ ceiling: number | null; floor: number | null; turningPoint: number | null; spot: number | null }> | null;
  priced: StoredAt<{ spot: number; hi: number; lo: number }> | null;
  ladder: Array<{ price: number }>;
}): { spec: PlanSpec; fromMs: number; leftOut: string[] } | { spec: null; why: string } {
  const map = input.map && input.map.atMs <= input.latestMs ? input.map : null;
  const priced = input.priced && input.priced.atMs <= input.latestMs ? input.priced : null;
  if (!map) return { spec: null, why: input.map ? "the morning map was stored after the rebuild cut-off" : "no morning map stored that session" };
  const start = map.value.spot ?? priced?.value.spot ?? null;
  if (start == null) return { spec: null, why: "no price stored with the morning map" };
  const all = input.ladder.map((l) => l.price).filter(fin);
  const up = all.filter((p) => p > start).sort((a, b) => a - b).slice(0, 7), dn = all.filter((p) => p < start).sort((a, b) => b - a).slice(0, 7);
  const leftOut = ["odds bands (the option-implied grid was not stored)", "unusual-volume areas (not stored by session)"];
  if (!priced) leftOut.push("priced move (no morning priced move stored by the cut-off)");
  const nextOf = (lvl: number | null, dir: 1 | -1) => (lvl == null ? null : all.filter((p) => (p - lvl) * dir > 0).sort((a, b) => (a - b) * dir)[0] ?? null);
  return {
    spec: {
      source: "ours", name: OUR_NAME, startPrice: start, hold: map.value.turningPoint,
      statedHigh: priced?.value.hi ?? null, statedLow: priced?.value.lo ?? null, close: null, inner: null, outer: null,
      breakout: map.value.ceiling != null ? { level: map.value.ceiling, next: nextOf(map.value.ceiling, 1) } : null,
      breakdown: map.value.floor != null ? { level: map.value.floor, next: nextOf(map.value.floor, -1) } : null,
      ladder: [...up, ...dn],
    },
    fromMs: Math.max(map.atMs, priced?.atMs ?? 0),
    leftOut,
  };
}

/** The views whose past plans cannot be rebuilt, with why (said in the scorecard's Details). */
export const NO_REBUILD_WHY: Record<Exclude<PlanView, "daily">, string> = {
  weekly: "no Week ceiling, floor or priced move was stored before this card existed, so the Week record starts from the first saved plan",
  monthly: "no Month ceiling, floor or priced move was stored before this card existed, so the Month record starts from the first saved plan",
  quarterly: "no 3M ceiling, floor or priced move was stored before this card existed, so the 3M record starts from the first saved plan",
};
