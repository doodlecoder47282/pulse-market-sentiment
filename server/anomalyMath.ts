// Lightweight anomaly detector + ML drift monitor (no heavy deps).
// Uses daily snapshot_history rows as the feature vector and scores today
// against the past days by straight-line distance over five standardised readings, each counted equally.
//
// This is the cheap-and-effective version of "isolation forest" — the goal is
// to flag days where today's market state is in the tail of historical similarity.

import { fullDate } from "../shared/fullDate";

export interface SnapHistoryRow {
  date: string;
  spy_close: number;
  composite: number;
  vix: number;
  net_gex: number;
  pcr_oi: number;
}

interface FeatureVec {
  date: string;
  features: number[];
}

const FEATURE_NAMES = ["composite_z", "vix_z", "net_gex_z", "pcr_oi_z", "spy_ret_5d_z"];

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
function spy5dRet(rows: SnapHistoryRow[], idx: number): number | null {
  if (idx + 5 >= rows.length) return null;
  const a = rows[idx + 5].spy_close, b = rows[idx].spy_close;
  if (!a || !b) return null;
  return (b - a) / a;
}

/** A stored day with all five readings, newest first. A day missing one is left out: a blank is not a zero reading. */
interface FullDay { date: string; raw: number[] }
function fullDays(rows: SnapHistoryRow[]): FullDay[] {
  return rows.flatMap((r, i) => {
    const raw = [r.composite, r.vix, r.net_gex, r.pcr_oi, spy5dRet(rows, i)];
    return raw.every(fin) ? [{ date: r.date, raw: raw as number[] }] : [];
  });
}
function buildFeatureMatrix(days: FullDay[]): FeatureVec[] {
  const stats = FEATURE_NAMES.map((_, k) => {
    const xs = days.map((d) => d.raw[k]);
    const m = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    const v = xs.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, xs.length - 1);
    return { m, sd: Math.sqrt(v) || 1 };
  });
  return days.map((d) => ({ date: d.date, features: d.raw.map((x, k) => (x - stats[k].m) / stats[k].sd) }));
}

function euclid(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) * (a[i] - b[i]);
  return Math.sqrt(s);
}

export interface AnomalyResult {
  date: string;
  features: { name: string; value: number | null; z: number }[];
  nearestNeighborDistance: number;
  meanDistance: number;
  pctileVsHistory: number;          // 0-100; 99 = today is in 1% most-anomalous
  isAnomaly: boolean;               // pctileVsHistory >= 95
  closestDates: { date: string; distance: number }[];
  /** Past days compared with, and stored days left out because a reading was missing. */
  comparedDays: number;
  leftOutDays: number;
  notes: string;
}

/** Days the newest stored row may trail the last finished session before the check is not read (a long weekend fits). */
export const ANOMALY_MAX_LAG_DAYS = 5;
export const NO_WRITER = "nothing on the desk saves the daily readings this check needs any more";
/** Why the store cannot answer for now; null when its newest row is recent. An old day is never scored as the latest one. */
export function storeProblem(newest: string | null, through: string): string | null {
  if (!newest) return `not read: no stored days, and ${NO_WRITER}`;
  const lag = (Date.parse(through) - Date.parse(newest)) / 86_400_000;
  return lag > ANOMALY_MAX_LAG_DAYS ? `not read: the newest stored day is ${fullDate(newest)}, and ${NO_WRITER}` : null;
}

/** Pure: the newest row against the ones before it. */
export function scoreAnomaly(rows: SnapHistoryRow[]): AnomalyResult | { error: string } {
  const days = fullDays(rows);
  if (!rows.length || days[0]?.date !== rows[0].date) return { error: rows.length ? `not read: ${rows[0].date} is missing one of its five readings` : "not read: no stored days" };
  if (days.length < 30) return { error: `not read: ${days.length} stored days have all five readings, and 30 are needed` };
  const matrix = buildFeatureMatrix(days);
  const today = matrix[0];
  const rest = matrix.slice(1);
  // Distance from today to each historical day
  const dists = rest.map(v => ({ date: v.date, distance: euclid(today.features, v.features) }))
    .sort((a, b) => a.distance - b.distance);
  // Distribution of *historical* nearest-neighbor distances (each day's NN to its rest-of-history)
  const histDists: number[] = [];
  for (let i = 0; i < rest.length; i++) {
    let nn = Infinity;
    for (let j = 0; j < rest.length; j++) {
      if (i === j) continue;
      const d = euclid(rest[i].features, rest[j].features);
      if (d < nn) nn = d;
    }
    if (Number.isFinite(nn)) histDists.push(nn);
  }
  histDists.sort((a, b) => a - b);
  const todayNN = dists[0]?.distance ?? Infinity;
  const rank = histDists.findIndex(d => d >= todayNN);
  const pct = rank < 0 ? 100 : (rank / histDists.length) * 100;
  const isAnomaly = pct >= 95;

  const closest = dists.slice(0, 5);
  const meanDistance = dists.slice(0, 10).reduce((a, b) => a + b.distance, 0) / Math.min(10, dists.length);

  const n = histDists.length;
  const notes = isAnomaly ? `Further from its nearest past day than ${pct.toFixed(0)}% of days were from theirs (n=${n}): few past days look like it.`
    : `Further from its nearest past day than ${pct.toFixed(0)}% of days were from theirs (n=${n}).`;

  return {
    date: today.date,
    // spy_ret_5d is computed (spy5dRet), not a snapshot_history column: reading it off the row gave
    // undefined, the field vanished from the JSON, and the client's toFixed on it threw, taking the
    // whole Edge Lab tab down. A value that is not finite is null, never a hole.
    features: FEATURE_NAMES.map((n, i) => {
      return { name: n, value: days[0].raw[i], z: today.features[i] };
    }),
    nearestNeighborDistance: todayNN,
    meanDistance,
    pctileVsHistory: pct,
    isAnomaly,
    closestDates: closest,
    comparedDays: rest.length,
    // The five oldest rows only supply the five-day return.
    leftOutDays: Math.max(0, rows.length - Math.min(5, rows.length) - days.length),
    notes,
  };
}

// ----- ML drift monitor -----
// We have prediction_outcomes graded over time. Track rolling brier-score / mean abs error
// across the last 30 vs prior 90 trades. If degrades > 25%, flag drift.

export interface DriftResult {
  /** meanAbsPctReturn and meanHit50 are fractions (0.45 = 45%), as stored in prediction_outcomes; the client multiplies by 100. */
  recent30: { count: number; /** Rows with a stored hit or miss: the n of meanHit50. */ hitN?: number; meanAbsPctReturn: number | null; meanHit50: number | null };
  prior90: { count: number; hitN?: number; meanAbsPctReturn: number | null; meanHit50: number | null };
  driftPctMae: number | null;       // % change in mean |realized return| (recent 30 vs prior 90); not an error measure
  driftPctHit: number | null;
  status: "stable" | "drifting" | "n/a";
  note: string;
}

/** Two shares compared: the z of their difference (pooled), null when either has no rows or there is no spread. */
export function shareDiffZ(k1: number, n1: number, k2: number, n2: number): number | null {
  if (!(n1 > 0) || !(n2 > 0)) return null;
  const p = (k1 + k2) / (n1 + n2), se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return se > 0 ? (k1 / n1 - k2 / n2) / se : null;
}

/** Pure: the newest 30 graded outcomes against the 90 before them, newest first. */
export function driftOf(rows: Array<{ pct_return: number | null; hit_50: number | null }>): DriftResult {
  if (rows.length < 30) {
    return { recent30: { count: rows.length, meanAbsPctReturn: null, meanHit50: null },
      prior90: { count: 0, meanAbsPctReturn: null, meanHit50: null },
      driftPctMae: null, driftPctHit: null, status: "n/a", note: `Not read: ${rows.length} graded outcomes, and 30 are needed.` };
  }
  const recent = rows.slice(0, 30);
  const prior = rows.slice(30, 120);
  const summarize = (xs: typeof rows) => {
    const ret = xs.map(r => Math.abs(r.pct_return ?? 0)).filter(Number.isFinite);
    const hit = xs.map(r => r.hit_50).filter(fin); // a row with no stored hit or miss is not a miss
    return {
      count: xs.length,
      hitN: hit.length,
      meanAbsPctReturn: ret.length ? ret.reduce((a, b) => a + b, 0) / ret.length : null,
      meanHit50: hit.length ? hit.reduce((a, b) => a + b, 0) / hit.length : null,
    };
  };
  const r = summarize(recent);
  const p = summarize(prior);
  const driftMae = (r.meanAbsPctReturn != null && p.meanAbsPctReturn != null && p.meanAbsPctReturn > 0)
    ? ((r.meanAbsPctReturn - p.meanAbsPctReturn) / p.meanAbsPctReturn) * 100 : null;
  const driftHit = (r.meanHit50 != null && p.meanHit50 != null && p.meanHit50 > 0)
    ? ((r.meanHit50 - p.meanHit50) / p.meanHit50) * 100 : null;
  // The sample gate comes FIRST: a verdict on a 5-row prior is not a verdict. And the first figure is the
  // mean absolute realized option return (a size of outcomes, larger for big winners as much as for big
  // losers), not an error: a rise in it alone is reported as a change, never as "degrading".
  // A fall is called only when it is larger than two samples this small would show by chance (95%): 9 of 30 against
  // 27 of 90, then 7 of 30, is a 22% relative fall and no evidence of anything.
  const k = (x: { meanHit50: number | null; hitN: number }) => Math.round((x.meanHit50 ?? 0) * x.hitN);
  const z = shareDiffZ(k(r), r.hitN, k(p), p.hitN);
  const shares = r.meanHit50 != null && p.meanHit50 != null ? `Closed at +50% or better: ${(r.meanHit50 * 100).toFixed(0)}% of the newest ${r.hitN}, ${(p.meanHit50 * 100).toFixed(0)}% of the ${p.hitN} before.` : "";
  let status: DriftResult["status"] = "stable";
  let note = `${shares} The difference is within what chance alone would show in samples this small.`;
  if (prior.length < 30) { status = "n/a"; note = `Not read: ${prior.length} earlier graded outcomes, and 30 are needed.`; }
  else if (z == null) { status = "n/a"; note = `${shares} No comparison can be made.`.trim(); }
  else if (z <= -1.96) { status = "drifting"; note = `${shares} The fall is larger than chance alone would usually show (95%).`; }
  else if (z >= 1.96) { note = `${shares} The rise is larger than chance alone would usually show (95%).`; }
  return { recent30: r, prior90: p, driftPctMae: driftMae, driftPctHit: driftHit, status, note };
}
