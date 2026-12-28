// shared/optionLevelRecord.ts
//
// WHAT PRICE DID AT THE OPTION LEVELS. The top card on Signals names a ceiling, a floor and a turning point
// each morning. This counts, over past sessions, what the index did the first time it reached each one after
// the morning map was taken: closed back away from it, closed through it, or neither. Scored by the same
// yardstick as the calendar levels (shared/levelRecord.ts, gradeFirstTouch): a 1-minute close 10 points back
// or 10 points through, whichever comes first, inside 30 minutes of the first touch.
//
// It is a record of what happened, in counts. It makes no claim that a level will hold next time, and the
// sessions are neighbours in time, so the counts are not independent events.
//
// The levels graded are the ones of the day's FIRST map in the regular session (the morning plan,
// server/odteMapLedger.ts), and only from the first whole minute after that map was taken: a level cannot be
// acted on before it is shown. Later maps of the day are not graded; the levels can move during the session.
// Pure, no I/O.

import { levelCalcName } from "./levelPlainName";
import type { IntraBar } from "./levelBoard";
import { etWallToEpochMs, sessionCloseMinutes, REGULAR_OPEN_MIN } from "./exchangeCalendar";
import { combineLevelRecord, gradeFirstTouch, LEVEL_RECORD_RULES, type LevelRecord, type LevelRecordRules, type LevelTouch, type SessionTouches } from "./levelRecord";

export const OPTION_LEVEL_RECORD_VERSION = "2026.11.30-1";

export interface MorningPlan {
  /** When the morning map was taken (epoch ms). */
  takenAtMs: number;
  ceiling: number | null;
  floor: number | null;
  turningPoint: number | null;
}

export const OPTION_LEVEL_KINDS: Array<{ key: "ceiling" | "floor" | "turning_point"; label: string; of: (p: MorningPlan) => number | null }> = [
  { key: "ceiling", label: levelCalcName("net-calming-above"), of: (p) => p.ceiling },
  { key: "floor", label: levelCalcName("net-calming-below"), of: (p) => p.floor },
  { key: "turning_point", label: levelCalcName("net-zero"), of: (p) => p.turningPoint },
];

/** Two levels this close in price are the same price (as in shared/levelRecord.ts). */
const SAME_PRICE = 0.005;

/** The first touch of each of the morning plan's levels in ONE finished session, with what followed. */
export type OptionSessionTouches = SessionTouches & {
  /** Level kinds the morning map named that day. */
  named?: string[];
  /** Of those, the kinds that started within `awayPts` of the price and were not scored. */
  nearKeys?: string[];
};

export function optionSessionTouches(date: string, bars: IntraBar[], plan: MorningPlan, nowMs: number, rules: LevelRecordRules = LEVEL_RECORD_RULES): OptionSessionTouches {
  const levels = OPTION_LEVEL_KINDS.map((k) => ({ key: k.key as string, label: k.label, price: k.of(plan) }));
  return namedSessionTouches(date, bars, levels, plan.takenAtMs, nowMs, () => rules, "the morning map named no ceiling, floor or turning point", rules);
}

/**
 * The same reading for any list of levels saved at `takenAtMs` (this record's three, and the morning reads of
 * shared/morningReads.ts): the first touch of each from the first whole minute after the save. `rulesFor` gives the
 * distances for a price; the minimum share of bars is `rules`'.
 */
export function namedSessionTouches(date: string, bars: IntraBar[], levels: ReadonlyArray<{ key: string; label: string; price: number | null }>, takenAtMs: number, nowMs: number, rulesFor: (price: number) => LevelRecordRules, noneReason: string, rules: LevelRecordRules = LEVEL_RECORD_RULES): OptionSessionTouches {
  const skip = (reason: string): SessionTouches => ({ date, skipped: reason, touches: null });
  const closeMin = sessionCloseMinutes(date);
  if (closeMin == null) return skip("not a trading session");
  const openMs = etWallToEpochMs(date, REGULAR_OPEN_MIN);
  const closeMs = etWallToEpochMs(date, closeMin);
  // Before anything about the bars: today's session is not "unreadable" for having no stored bars yet.
  if (nowMs < closeMs) return skip("session still in progress");
  if (!bars.length) return skip("no 1-minute bars stored for that session");
  const expected = closeMin - REGULAR_OPEN_MIN;
  if (bars[0].t !== openMs) return skip("no 1-minute bar starting at 09:30");
  if (bars.length < expected * rules.minCoverage) return skip(`${bars.length} of ${expected} 1-minute bars present`);
  if (!Number.isFinite(takenAtMs) || takenAtMs < openMs || takenAtMs >= closeMs) return skip("the morning map was not taken inside that session");
  // The first whole minute after the map was taken: the bar the map was taken in holds trading from before it.
  const fromMs = Math.floor(takenAtMs / 60_000) * 60_000 + 60_000;
  const from = bars.findIndex((b) => b.t >= fromMs);
  if (from < 0) return skip("no 1-minute bar after the morning map was taken");

  const groups: Array<{ keys: string[]; labels: string[]; price: number }> = [];
  for (const k of levels) {
    const price = k.price;
    if (price == null || !Number.isFinite(price) || !(price > 0)) continue;
    const g = groups.find((x) => Math.abs(x.price - price) < SAME_PRICE);
    if (g) { g.keys.push(k.key); g.labels.push(k.label); } else groups.push({ keys: [k.key], labels: [k.label], price });
  }
  if (!groups.length) return skip(noneReason);

  const touches: LevelTouch[] = [];
  let startedNear = 0;
  const named = groups.flatMap((g) => g.keys);
  const nearKeys: string[] = [];
  for (const g of groups) {
    const r = gradeFirstTouch(bars, from, g.price, rulesFor(g.price));
    if (r === "started_near") { startedNear++; nearKeys.push(...g.keys); continue; }
    if (r == null) continue;
    touches.push({ date, key: g.keys.join("+"), label: g.labels.join(" + "), keys: g.keys, price: g.price, side: r.side, touchedAt: r.touchedAt, outcome: r.outcome });
  }
  return { date, skipped: null, touches: touches.sort((a, b) => a.touchedAt - b.touchedAt), startedNear, named, nearKeys };
}

/** Per level kind: on how many read sessions the morning map named it, and on how many it began at the price. */
export type KindCounts = Record<string, { named: number; startedNear: number }>;
export type OptionLevelRecord = LevelRecord & { kinds: KindCounts };

/** The sessions combined, rows in the card's order (ceiling, floor, turning point); a kind never reached has a row of zeros. */
export function combineOptionLevelRecord(sessions: OptionSessionTouches[], rules: LevelRecordRules = LEVEL_RECORD_RULES): OptionLevelRecord {
  const r = combineLevelRecord(sessions.filter((s) => s.skipped !== "session still in progress"), rules);
  const byLevel = OPTION_LEVEL_KINDS.map((k) => r.byLevel.find((x) => x.key === k.key) ?? { key: k.key, label: k.label, touches: 0, held: 0, broke: 0, neither: 0, ungraded: 0 });
  const kinds: KindCounts = Object.fromEntries(OPTION_LEVEL_KINDS.map((k) => [k.key, { named: 0, startedNear: 0 }]));
  for (const s of sessions) {
    if (s.skipped != null) continue;
    for (const k of s.named ?? []) if (kinds[k]) kinds[k].named++;
    for (const k of s.nearKeys ?? []) if (kinds[k]) kinds[k].startedNear++;
  }
  return { ...r, version: OPTION_LEVEL_RECORD_VERSION, byLevel, kinds };
}

const times = (n: number) => `${n} time${n === 1 ? "" : "s"}`;

/** One line per level kind, counts only: "Ceiling: reached 3 times, 2 held, 1 broke". */
export function optionLevelRows(r: LevelRecord & { kinds?: KindCounts }): string[] {
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  return r.byLevel.map((t) => {
    const k = r.kinds?.[t.key];
    // Where the count comes from: a level never named, or already at the price, is not one that "was not reached".
    if (k && !k.named) return `${t.label}: not named on any day read`;
    const lead = k ? `${t.label}: named on ${days(k.named)}${k.startedNear ? `, already at the price on ${k.startedNear}` : ""}, ` : `${t.label}: `;
    if (!t.touches) {
      const rest = k ? k.named - k.startedNear : null;
      if (rest === 0) return lead.replace(/, $/, "");
      return `${lead}not reached${k && k.startedNear ? ` on the other ${rest}` : ""}`;
    }
    const parts = [`${t.held} held`, `${t.broke} broke`];
    if (t.neither) parts.push(`${t.neither} neither`);
    if (t.ungraded) parts.push(`${t.ungraded} not graded`);
    const left = k ? k.named - k.startedNear - t.touches : 0;
    return `${lead}reached ${times(t.touches)}, ${parts.join(", ")}${left > 0 ? `, not reached on ${left}` : ""}`;
  });
}

/** The rule in one sentence, from the numbers in force. */
export function optionLevelRule(rules: LevelRecordRules = LEVEL_RECORD_RULES): string {
  return `Held means the index closed a minute ${rules.awayPts} points back from the level before it closed one ${rules.throughPts} points beyond it, within ${rules.horizonMin} minutes of first reaching it; broke is the reverse. Only the morning's levels are scored, and only the first time each is reached that day. A level is reached only on days the price moved all the way to it, and the level scored is the morning's: it can move during the day.`;
}

export interface OptionLevelRecordPart {
  measure: string;
  record: OptionLevelRecord;
  rows: string[];
  /** Set while the touches are too few to read as a rate. */
  caution: string | null;
  recent: LevelTouch[];
}


export interface MapDayPlan { dateEt: string; kind: string | null; plan: MorningPlan }

/** The morning plan of a ledger row; null when the row holds no readable first map. */
export function planOfRow(r: { date_et: string; first_at: number | null; first_json: string | null }): MapDayPlan | null {
  if (!r.first_json || r.first_at == null) return null;
  let m: any;
  try { m = JSON.parse(r.first_json); } catch { return null; }
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const lm = m?.landmarks ?? {};
  // The card's own rule (client/src/components/TodayCard.tsx): with no wall above, the pin stands in as the
  // ceiling when it is above the price; with no level below, as the floor when it is below. The record scores
  // the level the card showed.
  const spot = num(m?.spot), pin = num(lm.pin);
  const ceiling = num(lm.wallAbove) ?? (pin != null && spot != null && pin > spot ? pin : null);
  const floor = num(lm.magnetBelow) ?? (pin != null && spot != null && pin < spot ? pin : null);
  return {
    dateEt: r.date_et,
    kind: typeof m?.weighting?.kind === "string" ? m.weighting.kind : null,
    plan: { takenAtMs: r.first_at, ceiling, floor, turningPoint: num(lm.flip) },
  };
}

/** Pure: one measure's days graded against the stored bars. */
export function optionLevelPart(measure: string, days: MapDayPlan[], sessions: Map<string, IntraBar[]>, nowMs: number): OptionLevelRecordPart {
  const outs: OptionSessionTouches[] = days.map((d) => optionSessionTouches(d.dateEt, sessions.get(d.dateEt) ?? [], d.plan, nowMs));
  const record = combineOptionLevelRecord(outs);
  return { measure, record, rows: optionLevelRows(record), caution: fewTouchesNote(record), recent: outs.flatMap((o) => o.touches ?? []).sort((a, b) => b.touchedAt - a.touchedAt) };
}

const MEASURE_NAME: Record<string, string> = { oi: "open interest alone", oi_plus_quarter_volume: "open interest plus a quarter of the day's volume" };

/** Pure: plans and bars in, the two parts out. */
export function buildOptionLevelParts(plans: MapDayPlan[], sessions: Map<string, IntraBar[]>, nowMs: number): { current: OptionLevelRecordPart; earlier: OptionLevelRecordPart | null } {
  const now = plans.filter((p) => p.kind === "oi");
  const before = plans.filter((p) => p.kind !== "oi");
  return {
    current: optionLevelPart(MEASURE_NAME.oi, now, sessions, nowMs),
    earlier: before.length ? optionLevelPart(MEASURE_NAME.oi_plus_quarter_volume, before, sessions, nowMs) : null,
  };
}

export interface OptionLevelComparison {
  /** The measure the card used on these days, graded on these days only. */
  shown: OptionLevelRecordPart;
  /** The other measure, read within minutes of the morning map on the same days. Never shown as the card's levels. */
  other: OptionLevelRecordPart;
  /** Days on which the two measures named a different ceiling, floor or turning point. */
  daysDiffering: number;
  days: number;
}

/**
 * Pure: the same mornings graded on both measures. Only days that hold both a morning map on the measure in
 * use (open interest alone) and a comparison map on the blend are counted, so the two tallies cover the same
 * days and the same price bars. Null when no day holds both.
 */
export function buildOptionLevelComparison(plans: MapDayPlan[], alts: MapDayPlan[], sessions: Map<string, IntraBar[]>, nowMs: number): OptionLevelComparison | null {
  const altBy = new Map(alts.filter((a) => a.kind === "oi_plus_quarter_volume").map((a) => [a.dateEt, a] as const));
  const both = plans.filter((p) => p.kind === "oi" && altBy.has(p.dateEt));
  if (!both.length) return null;
  // Both measures are graded from the same minute: the later of the two reads. Otherwise the level shown
  // first could score a touch in the gap that the other never had the chance to.
  const from = (p: MapDayPlan) => Math.max(p.plan.takenAtMs, altBy.get(p.dateEt)!.plan.takenAtMs);
  const shown = both.map((p) => ({ ...p, plan: { ...p.plan, takenAtMs: from(p) } }));
  const others = both.map((p) => { const a = altBy.get(p.dateEt)!; return { ...a, plan: { ...a.plan, takenAtMs: from(p) } }; });
  // The turning point is a re-priced crossing read minutes apart at a different price, so it is compared
  // within a few points; ceiling and floor are strikes and are compared exactly.
  const near = (a: number | null, b: number | null) => (a == null || b == null ? a === b : Math.abs(a - b) <= COMPARISON_TURNING_POINT_PTS);
  const differs = (a: MorningPlan, b: MorningPlan) => a.ceiling !== b.ceiling || a.floor !== b.floor || !near(a.turningPoint, b.turningPoint);
  return {
    shown: optionLevelPart(MEASURE_NAME.oi, shown, sessions, nowMs),
    other: optionLevelPart(MEASURE_NAME.oi_plus_quarter_volume, others, sessions, nowMs),
    daysDiffering: both.filter((p) => differs(p.plan, altBy.get(p.dateEt)!.plan)).length,
    days: both.length,
  };
}

/** Turning points this close on the two measures count as the same level in the comparison's day count. */
export const COMPARISON_TURNING_POINT_PTS = 5;

/** Fewer touches than this is too few to read as a rate; the card says so with the count. */
export const FEW_TOUCHES = 20;
/** The caution shown while the touches are few; null once there are enough. */
export function fewTouchesNote(r: LevelRecord): string | null {
  const n = r.total.touches;
  if (!n || n >= FEW_TOUCHES) return null;
  return `${n} touch${n === 1 ? "" : "es"} in ${r.sessions} session${r.sessions === 1 ? "" : "s"} from one stretch of time: too few to read as a rate, and days next to each other are not independent.`;
}

/** The comparison map is only kept when it was read within this long of the morning map: later than that it
 *  describes a different moment and comparing the two would say nothing about the measures. */
export const ALT_MORNING_WITHIN_MS = 10 * 60_000;

/** Pure: which measure to read for the comparison, or why not. The morning map on open interest alone is
 *  compared with the blend (open interest plus a quarter of the day's volume), and the other way round. */
export function altMorningDue(day: { firstAt: number | null; firstKind: string | null; hasAlt: boolean } | null, nowMs: number): { due: boolean; mode: "oi" | "hybrid" | null; why: string } {
  if (!day || day.firstAt == null) return { due: false, mode: null, why: "no morning map yet" };
  if (day.hasAlt) return { due: false, mode: null, why: "already kept" };
  if (nowMs - day.firstAt > ALT_MORNING_WITHIN_MS) return { due: false, mode: null, why: "too long after the morning map to compare" };
  if (day.firstKind === "oi") return { due: true, mode: "hybrid", why: "due" };
  if (day.firstKind === "oi_plus_quarter_volume") return { due: true, mode: "oi", why: "due" };
  return { due: false, mode: null, why: "the morning map does not say which measure it used" };
}

