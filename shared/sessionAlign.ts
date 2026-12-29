// Two or more daily close series on the sessions they all hold, so a missing bar on one side cannot set a 20-session
// return beside a 21-session one. Pure.
import { fullDate } from "./fullDate";

export interface DayClose { date: string; close: number }

/** The sessions every series holds (oldest first) with each series' closes on them. Empty when any series is empty. */
export function commonSessions(series: ReadonlyArray<readonly DayClose[]>): { dates: string[]; closes: number[][] } {
  if (!series.length) return { dates: [], closes: [] };
  const maps = series.map((s) => new Map(s.filter((r) => Number.isFinite(r.close) && r.close > 0).map((r) => [r.date, r.close] as const)));
  const dates = Array.from(maps[0].keys()).filter((d) => maps.every((m) => m.has(d))).sort();
  return { dates, closes: maps.map((m) => dates.map((d) => m.get(d) as number)) };
}

/** An equal-weight basket from 1: each session's change is the average of its members' percent changes, never of their prices. */
export function equalWeightIndex(closes: ReadonlyArray<readonly number[]>): number[] {
  const n = closes[0]?.length ?? 0;
  if (!n) return [];
  const out = [1];
  for (let i = 1; i < n; i++) out.push(out[i - 1] * (closes.reduce((a, c) => a + c[i] / c[i - 1], 0) / closes.length));
  return out;
}

/**
 * Stored closes inside the window the last refresh rewrote: two years to the newest one, less a week. Older rows keep the
 * prices of an earlier refresh, so a split since then would sit between them as a fall or a jump.
 */
export function refreshedRows<T extends { date: string }>(rows: readonly T[]): T[] {
  if (!rows.length) return [];
  const last = new Date(`${rows[rows.length - 1].date}T12:00:00Z`);
  last.setUTCFullYear(last.getUTCFullYear() - 2); last.setUTCDate(last.getUTCDate() + 7);
  const from = last.toISOString().slice(0, 10);
  return rows.filter((r) => r.date >= from);
}

/** A fund's close does not move by 40% in one session: such a step is a split stored on two price scales. */
const SPLIT_STEP = 1.4;
/** The usual splits, new shares for old, and how near the step has to be (that session's own move is in it). */
const SPLITS: ReadonlyArray<readonly [number, string]> = [[2, "2-for-1"], [3, "3-for-1"], [4, "4-for-1"], [1.5, "3-for-2"], [1 / 2, "1-for-2"], [1 / 3, "1-for-3"], [1 / 4, "1-for-4"], [2 / 3, "2-for-3"]];
const NEAR = 0.02;

/**
 * Every stored close on the newest rows' price scale. Each step too large to be one session's move is matched to a usual
 * split and the rows before it rescaled by that ratio; a step that matches none drops them. `notes` say which, dated.
 */
export function oneSplitScale<T extends DayClose>(rows: readonly T[]): { rows: T[]; notes: string[] } {
  const out: T[] = [], notes: string[] = [];
  let by = 1; // what the row being read is divided by
  for (let i = rows.length - 1; i >= 0; i--) {
    const next = rows[i + 1];
    if (next) {
      const step = rows[i].close / next.close; // 2 before a 2-for-1 split
      if (!(step <= SPLIT_STEP && step >= 1 / SPLIT_STEP)) {
        const hit = SPLITS.find(([x]) => Math.abs(step / x - 1) <= NEAR), day = fullDate(next.date);
        if (!hit) { notes.push(`closes before ${day} are left out: the step there matches no usual split.`); break; }
        by *= hit[0];
        notes.push(`closes before ${day} were stored before a ${hit[1]} split and are rescaled for it.`);
      }
    }
    out.push(by === 1 ? rows[i] : { ...rows[i], close: rows[i].close / by });
  }
  return { rows: out.reverse(), notes };
}
