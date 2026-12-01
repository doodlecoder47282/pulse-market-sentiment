// The morning sheet on the Signals Today card: the day's first option levels, taken once and left as they
// were, with what the index has done at each since and how that kind of level has done before.
//
// Owner, 2026-12-01: a friend posts five numbers at 9:20 AM that stay put all day; ours moved (the ceiling read
// 7,400, 7,420 and 7,405 in one morning). "Implement this and make sure these levels are meaning something."
//
// The frozen levels are the map ledger's first map of the session (server/odteMapLedger.ts), read through
// planOfRow, the same row and the same reading the record grades, so the sheet and the record can never name
// different prices. "Meaning something" is two things beside each level, both facts:
//   - so far today: whether a 5-minute bar reached it after the map was taken, when, and where the price is now;
//   - the record of that kind of morning level: how often it was reached, and what followed, with the counts.
// No verdict is given in session: the record grades on 1-minute bars after the close, by its own rule.

import { etTime } from "./etTime";
import { LEVEL_RECORD_RULES } from "./levelRecord";

export interface MorningLevels {
  takenAtMs: number;
  /** When the option chain behind the morning map was read; null when the map did not say. */
  chainAsOfMs: number | null;
  spot: number;
  /** "open_interest" or "oi_plus_quarter_volume" (the labelled fallback); null when not stated. */
  weightingKind: string | null;
  ceiling: number | null;
  floor: number | null;
  turningPoint: number | null;
  /** The next level past the ceiling / floor on the morning map, when there was one. */
  beyondAbove: { level: number; name: string } | null;
  beyondBelow: { level: number; name: string } | null;
}

/** One 5-minute bar of today: its start as minutes after midnight ET, and its high, low and close. */
export interface PathBar { min: number; high: number; low: number; close: number }
export interface TodaySoFar { spot: number; path: readonly PathBar[] }

export interface KindRecord { named: number; startedNear: number; touches: number; held: number; broke: number; neither: number; ungraded: number }
export type RecordByKind = Partial<Record<"ceiling" | "floor" | "turning_point", KindRecord>>;

export interface MorningRow {
  key: "ceiling" | "turning_point" | "floor";
  name: string;
  price: number;
  /** Where it sat against the price when the map was taken. */
  side: "above" | "below";
  status: "started_at" | "not_reached" | "reached";
  reachedMin: number | null;
  /** What happened at it so far today. */
  line: string;
  /** The kind's record, short, for the row itself. */
  record: string;
  /** For the notes: the next level past it on the morning map. */
  beyond: string | null;
}

export interface MorningSheet {
  state: "ok" | "not_taken" | "demo" | "unavailable";
  heading: string;
  rows: MorningRow[];
  notes: string[];
}

/** Touches needed before a row stops saying "too few to read". Hand-set. */
export const MORNING_RECORD_MIN_TOUCHES = 20;

const n0 = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const clock = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};
const times = (n: number) => `${n} time${n === 1 ? "" : "s"}`;
const days = (n: number) => `${n} morning${n === 1 ? "" : "s"}`;

/** Minutes after midnight ET of the first whole minute after the map was taken (the record's own starting point). */
export function firstMinuteAfter(takenAtMs: number): number {
  const t = etTime(takenAtMs); // "9:31 AM"
  const m = /^(\d{1,2}):(\d{2}) ([AP])M/.exec(t);
  if (!m) return 24 * 60;
  const h = (Number(m[1]) % 12) + (m[3] === "P" ? 12 : 0);
  return h * 60 + Number(m[2]) + 1;
}

/** "Record: 0 held, 4 broke, 1 neither of 5 reached (too few to read)." The measure and dates are named once, in the notes. */
export function recordLine(r: KindRecord | null | undefined): string {
  if (!r || r.named === 0) return "Record: none yet.";
  if (r.touches === 0) return `Record: named on ${days(r.named)}, not reached on a scored one yet.`;
  const parts = [`${r.held} held`, `${r.broke} broke`, `${r.neither} neither`];
  if (r.ungraded) parts.push(`${r.ungraded} not graded`);
  const few = r.touches < MORNING_RECORD_MIN_TOUCHES ? " (too few to read)" : "";
  return `Record: ${parts.join(", ")} of ${r.touches} reached${few}.`;
}

function row(key: MorningRow["key"], name: string, price: number, m: MorningLevels, today: TodaySoFar | null, rec: KindRecord | null | undefined, beyond: MorningLevels["beyondAbove"]): MorningRow {
  const side: MorningRow["side"] = price > m.spot ? "above" : "below";
  const record = recordLine(rec);
  const beyondLine = beyond ? `Next level past the morning ${name} on the morning map: ${n0(beyond.level)} (${beyond.name}).` : null;
  const base = { key, name, price, side, beyond: beyondLine, record };
  if (Math.abs(price - m.spot) < LEVEL_RECORD_RULES.awayPts) {
    // The record decides this from the 1-minute close just after the map, which can differ from the map's own price.
    return { ...base, status: "started_at", reachedMin: null, line: `${n0(price)}: within ${LEVEL_RECORD_RULES.awayPts} points of the index when the map was taken, so the record will most likely not score it today.` };
  }
  if (!today) return { ...base, status: "not_reached", reachedMin: null, line: `${n0(price)}: today's bars were not read, so what happened at it is not known.` };
  // Only whole 5-minute bars that START after the map was taken: a bar that began before it holds trading from
  // before the level existed. The minutes between the map and the next bar are therefore not looked at, and
  // the line says from when it does look.
  const from = firstMinuteAfter(m.takenAtMs);
  const bars = today.path.filter((b) => b.min >= from && Number.isFinite(b.high) && Number.isFinite(b.low));
  const start = bars.length ? bars[0].min : Math.ceil(from / 5) * 5;
  const hit = bars.find((b) => (side === "above" ? b.high >= price : b.low <= price)) ?? null;
  const now = today.spot;
  const where = Math.abs(now - price) < 0.5 ? "the index is at it now" : `the index is now ${n0(Math.abs(now - price))} points ${now > price ? "above" : "below"} it`;
  if (!hit) {
    const ext = bars.length ? (side === "above" ? Math.max(...bars.map((b) => b.high)) : Math.min(...bars.map((b) => b.low))) : null;
    const short = ext != null ? `; the ${side === "above" ? "high" : "low"} in that time was ${n0(ext)}, ${n0(Math.abs(price - ext))} points short` : "";
    return { ...base, status: "not_reached", reachedMin: null, line: `${n0(price)}: not reached in a 5-minute bar from ${clock(start)} ET on${short}.` };
  }
  return { ...base, status: "reached", reachedMin: hit.min, line: `${n0(price)}: reached in the 5-minute bar starting ${clock(hit.min)} ET; ${where}.` };
}

export interface MorningSheetOptions {
  /** A state that replaces the sheet: the demo edition keeps no ledger; a failed read. */
  state?: "demo" | "unavailable";
  /** With no morning map: why. "before_open": not taken yet; "no_session": no session today; "none_kept": the session has started and none was kept. */
  noMap?: "before_open" | "no_session" | "none_kept";
  /** Which mornings the record counts, said once: "mornings counted on open interest alone, 2026-11-30 to 2026-12-01 (2 sessions)". */
  recordOf?: string | null;
}

export function morningSheet(m: MorningLevels | null | undefined, today: TodaySoFar | null | undefined, record: RecordByKind | null | undefined, opts: MorningSheetOptions = {}): MorningSheet {
  if (opts.state === "demo") return { state: "demo", heading: "This morning's levels: not kept in the demo edition.", rows: [], notes: [] };
  if (opts.state === "unavailable") return { state: "unavailable", heading: "This morning's levels: could not be read just now.", rows: [], notes: [] };
  if (!m) {
    const heading = opts.noMap === "no_session" ? "No session today, so no morning levels are taken."
      : opts.noMap === "none_kept" ? "No morning levels were kept today: no priced option map was read during the session."
      : "Today's morning levels are taken at the first read after 9:30 AM ET and then left as they were. Until then the levels above are the last session's.";
    return { state: "not_taken", heading, rows: [], notes: [] };
  }
  const rows: MorningRow[] = [];
  if (m.ceiling != null) rows.push(row("ceiling", "ceiling", m.ceiling, m, today ?? null, record?.ceiling, m.beyondAbove));
  if (m.turningPoint != null) rows.push(row("turning_point", "turning point", m.turningPoint, m, today ?? null, record?.turning_point, null));
  if (m.floor != null) rows.push(row("floor", "floor", m.floor, m, today ?? null, record?.floor, m.beyondBelow));
  rows.sort((a, b) => b.price - a.price);
  const chain = m.chainAsOfMs != null && Math.abs(m.chainAsOfMs - m.takenAtMs) > 60_000 ? `, from option data read ${etTime(m.chainAsOfMs)} ET` : "";
  const notes: string[] = [];
  if (m.weightingKind === "oi_plus_quarter_volume") notes.push("This morning's map counted open interest plus a quarter of the day's volume, because open interest alone could not be read: the labelled fallback.");
  if (!rows.length) notes.push("The morning map named no ceiling, floor or turning point.");
  for (const r of rows) if (r.beyond) notes.push(r.beyond);
  const rule = LEVEL_RECORD_RULES;
  notes.push(`These do not move during the day; the levels above do. "Reached" here is a whole 5-minute bar, starting after the map was taken, touching the price. Held or broke is decided after the close by the record's rule: a 1-minute close ${rule.throughPts} points past it or ${rule.awayPts} points back, within ${rule.horizonMin} minutes of first reaching it.`);
  notes.push(opts.recordOf ? `Each record is for ${opts.recordOf}: what followed the first time that morning's level was reached. A level that started within ${rule.awayPts} points of the index is not scored.` : "The record of these levels could not be read.");
  return { state: "ok", heading: `Today's morning levels, taken ${etTime(m.takenAtMs)} ET with the index at ${n0(m.spot)}${chain}`, rows, notes };
}

/** The record's per-kind counts (shared/optionLevelRecord.ts) in the shape the sheet reads; null when there is no record. */
export function recordByKind(r: { byLevel?: Array<{ key: string; touches: number; held: number; broke: number; neither: number; ungraded: number }>; kinds?: Record<string, { named: number; startedNear: number }> } | null | undefined): RecordByKind | null {
  if (!r || !Array.isArray(r.byLevel)) return null;
  const out: RecordByKind = {};
  for (const key of ["ceiling", "floor", "turning_point"] as const) {
    const t = r.byLevel.find((x) => x.key === key);
    const k = r.kinds?.[key];
    if (!t && !k) continue;
    out[key] = { named: k?.named ?? 0, startedNear: k?.startedNear ?? 0, touches: t?.touches ?? 0, held: t?.held ?? 0, broke: t?.broke ?? 0, neither: t?.neither ?? 0, ungraded: t?.ungraded ?? 0 };
  }
  return out;
}

interface RecordPartLike { measure: string; record: { sessions?: number; total?: { touches: number; held: number; broke: number; neither: number; ungraded?: number } } }

/**
 * One line of the option-level record for the card, with its counts: both measures named, never added
 * together, and "too few to read" said while the touches are few. The full tallies are one tap away.
 */
export function recordSummaryLine(current: RecordPartLike | null | undefined, earlier: RecordPartLike | null | undefined, loading = false, failed = false): string {
  if (loading) return "Reading the record of these levels…";
  if (failed || (!current && !earlier)) return "Record of these levels: not read just now.";
  const part = (p: RecordPartLike | null | undefined): string | null => {
    const n = p?.record.sessions ?? 0;
    if (!p || n === 0) return null;
    const t = p.record.total;
    // One touch per price (a ceiling and a turning point at one price count once), and every touch is one of
    // held, broke, neither or not graded, so the parts add up to the count.
    const what = t && t.touches > 0
      ? `a level was reached ${times(t.touches)}: ${t.held} held, ${t.broke} broke, ${t.neither} neither${t.ungraded ? `, ${t.ungraded} not graded` : ""}`
      : "no level reached yet";
    return `${n} session${n === 1 ? "" : "s"} counted on ${p.measure}, ${what}`;
  };
  const parts = [part(current), part(earlier)].filter((x): x is string => !!x);
  if (!parts.length) return "Record of these levels: no finished session read yet.";
  const touches = (current?.record.total?.touches ?? 0);
  const few = touches < MORNING_RECORD_MIN_TOUCHES ? " On today's measure, too few to read as a rate." : "";
  return `How these levels have done: ${parts.join("; ")}.${few}`;
}

