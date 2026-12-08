// shared/engineRecord.ts
//
// The live graded record of the price physics engine: one row per session per horizon, saved from the
// settled close the ranges start from, and graded when the horizon's last close is in the stored bars
// (the pattern of shared/projectionRecord.ts). No rate is shown under ENGINE_RECORD_MIN graded rows, and a
// rate is always shown with its count. Pure, no I/O.

import type { EngineBar, EngineView } from "./engineTypes";

/** No rate under this many graded rows (hand-set, the owner's rule for this build). */
export const ENGINE_RECORD_MIN = 30;
/** Rows whose target is this many calendar days past with no bar are closed ungraded. */
export const ENGINE_RECORD_GIVE_UP_DAYS = 10;

export interface EngineRecordRow {
  anchorDate: string;
  h: number;
  targetDate: string;
  anchorClose: number;
  q10: number; q25: number; q75: number; q90: number;
  /** The baseline's 80% range, saved beside it so the two are graded on the same closes. */
  b10: number; b90: number;
  /** The nearest level above and below with the odds shown for them (null when none were shown). */
  upLevel: number | null; upOdds: number | null;
  dnLevel: number | null; dnOdds: number | null;
  method: string | null;
}

/** The rows to save from a live answer: one per horizon. */
export function engineRowsToSave(v: EngineView): EngineRecordRow[] {
  if (v.state !== "ok" || !v.anchorDate || !(v.anchorClose != null && v.anchorClose > 0)) return [];
  // A horizon whose target close has passed is decided: nothing is saved for it.
  return v.horizons.filter((h) => !h.ended).map((h) => {
    const up = h.levels.filter((l) => l.side === "above" && l.touch != null).sort((a, b) => a.price - b.price)[0] ?? null;
    const dn = h.levels.filter((l) => l.side === "below" && l.touch != null).sort((a, b) => b.price - a.price)[0] ?? null;
    return {
      anchorDate: v.anchorDate!, h: h.h, targetDate: h.targetDate, anchorClose: v.anchorClose!,
      q10: h.engine.q10, q25: h.engine.q25, q75: h.engine.q75, q90: h.engine.q90, b10: h.baseline.q10, b90: h.baseline.q90,
      upLevel: up?.price ?? null, upOdds: up?.touch ?? null, dnLevel: dn?.price ?? null, dnOdds: dn?.touch ?? null, method: h.touchShown,
    };
  });
}

export interface EngineGrade {
  close: number;
  in80: boolean; in50: boolean; below10: boolean; above90: boolean;
  baseIn80: boolean;
  /** Interval scores of the 80% range (log units), the engine's and the baseline's. */
  is80: number; baseIs80: number;
  upTouched: boolean | null; dnTouched: boolean | null;
}

const score80 = (lo: number, hi: number, c: number, a: number) => {
  const l = Math.log(lo / a), u = Math.log(hi / a), y = Math.log(c / a);
  return u - l + 10 * (Math.max(0, l - y) + Math.max(0, y - u));
};

/** Grade a row once the bars hold its target close; null while they do not. */
export function gradeEngineRow(row: EngineRecordRow, bars: readonly EngineBar[]): EngineGrade | null {
  const path = bars.filter((b) => b.date > row.anchorDate && b.date <= row.targetDate);
  const end = path[path.length - 1];
  if (!end || end.date !== row.targetDate) return null;
  const c = end.close;
  const hi = Math.max(...path.map((b) => b.high)), lo = Math.min(...path.map((b) => b.low));
  return {
    close: c,
    in80: c >= row.q10 && c <= row.q90, in50: c >= row.q25 && c <= row.q75, below10: c < row.q10, above90: c > row.q90,
    baseIn80: c >= row.b10 && c <= row.b90,
    is80: score80(row.q10, row.q90, c, row.anchorClose), baseIs80: score80(row.b10, row.b90, c, row.anchorClose),
    upTouched: row.upLevel != null ? hi >= row.upLevel : null,
    dnTouched: row.dnLevel != null ? lo <= row.dnLevel : null,
  };
}
