// Two or more daily close series on the sessions they all hold, so a missing bar on one side cannot set a 20-session
// return beside a 21-session one. Pure.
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
/** The rows after the last such step (all of them when there is none), for a record that uses every stored session. */
export function afterSplitStep<T extends DayClose>(rows: readonly T[]): T[] {
  for (let i = rows.length - 1; i > 0; i--) {
    const x = rows[i].close / rows[i - 1].close;
    if (x > SPLIT_STEP || x < 1 / SPLIT_STEP) return rows.slice(i);
  }
  return [...rows];
}
