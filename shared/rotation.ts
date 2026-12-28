// The rotation read's one rule (owner's calculation check, December 28, 2026). An axis has a direction only when one of
// its pairs passes the corrected test: Benjamini-Hochberg q at or under ROTATION_Q across every reading of the snapshot
// (server/regime.ts), with the pair's own return pointing the same way. The headline, the axis cards, the chip on the
// other tabs and Edge Lab all read that direction from here, so none can name a rotation the others do not. Pure.

export type RotationAxis = "risk" | "growth" | "cyclical" | "size";
export type RotationStage = "not_started" | "early" | "mid" | "mature";
export type Direction = 1 | -1 | 0;

/** The corrected test's line. */
export const ROTATION_Q = 0.05;
export const NO_ROTATION = "No clear rotation";

const POSITIVE: Record<RotationAxis, string> = { risk: "risk-on", growth: "growth-led", cyclical: "cyclical-led", size: "small-cap-led" };
const NEGATIVE: Record<RotationAxis, string> = { risk: "risk-off", growth: "value-led", cyclical: "defensive-led", size: "large-cap-led" };
export const axisWord = (axis: RotationAxis, d: Direction): string => (d > 0 ? POSITIVE[axis] : d < 0 ? NEGATIVE[axis] : "no clear rotation");

/** Sessions in a row the move has been large (|z| 1.5 or more, one direction). None yet is not started, never early. */
export function rotationStage(days: number): RotationStage {
  return !(days > 0) ? "not_started" : days <= 10 ? "early" : days <= 30 ? "mid" : "mature";
}
export const STAGE_WORD: Record<RotationStage, string> = { not_started: "not started", early: "early", mid: "mid-stage", mature: "mature" };
export const STAGE_RULE = "Stage, by sessions in a row at |z| 1.5 or more: 0 not started, 1 to 10 early, 11 to 30 mid-stage, over 30 mature.";

/** One reading's direction: 0 unless it passes the corrected test and its return over the window agrees with the sign. */
export function readingDirection(r: { z: number; roc: number; q: number | null | undefined }): Direction {
  if (r.q == null || !Number.isFinite(r.q) || r.q > ROTATION_Q || !Number.isFinite(r.z) || !(r.z * r.roc > 0)) return 0;
  return r.z > 0 ? 1 : -1;
}

/**
 * An axis from its readings' directions: the direction the passing pairs share, and the pair it rests on (the lowest q,
 * always one that points the axis's way). Two passing pairs that point opposite ways are no clear rotation.
 */
export function axisCall<T extends { direction: Direction; z: number; q: number }>(readings: readonly T[]): { direction: Direction; lead: T | null; split: boolean } {
  const pass = readings.filter((r) => r.direction !== 0);
  if (!pass.length) return { direction: 0, lead: null, split: false };
  if (pass.some((r) => r.direction !== pass[0].direction)) return { direction: 0, lead: null, split: true };
  return { direction: pass[0].direction, lead: [...pass].sort((a, b) => a.q - b.q || Math.abs(b.z) - Math.abs(a.z))[0], split: false };
}

/** What the screens hold of an axis. `lead` is the pair the direction rests on. */
export interface RotationAxisRead {
  axis: RotationAxis; direction: Direction; stage: RotationStage | string;
  lead?: { label: string; z: number } | null;
  readings?: readonly unknown[];
}
export const axisRead = (a: Pick<RotationAxisRead, "readings">): boolean => !Array.isArray(a.readings) || a.readings.length > 0;
/** The axes with a named rotation, the largest first. The headline and the chip both lead with the first. */
export function namedAxes<T extends RotationAxisRead>(axes: readonly T[] | null | undefined): T[] {
  return (axes ?? []).filter((a) => axisRead(a) && a.direction !== 0 && a.lead != null)
    .sort((a, b) => Math.abs(b.lead!.z) - Math.abs(a.lead!.z));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const stageWord = (s: string) => STAGE_WORD[s as RotationStage] ?? s;
/** The read's headline: a named rotation, none, none on the axes that were read, or not read. */
export function rotationHeadline(axes: readonly RotationAxisRead[]): string {
  const read = axes.filter(axisRead);
  if (!read.length) return "Rotation read unavailable";
  const top = namedAxes(axes)[0];
  if (top) return `${cap(axisWord(top.axis, top.direction))} rotation, ${stageWord(top.stage)}`;
  return read.length < axes.length ? `${NO_ROTATION} on the axes read` : NO_ROTATION;
}

export const sigmaText = (z: number, digits = 1): string => {
  const t = Math.abs(z).toFixed(digits);
  return `${Number(t) === 0 ? "" : z < 0 ? "−" : "+"}${t}σ`;
};
/** The chip on the other tabs: the headline's own answer, short. */
export function rotationChipText(axes: readonly RotationAxisRead[] | null | undefined, dataState?: string | null): string {
  const read = (axes ?? []).filter(axisRead);
  if (!read.length || dataState === "unavailable") return "Rotation: unavailable";
  const part = dataState === "partial" ? "partial" : null, top = namedAxes(axes)[0];
  if (!top) return `Rotation: none clear${part ? ` (${part})` : ""}`;
  return `Rotation: ${axisWord(top.axis, top.direction)} ${sigmaText(top.lead!.z)} (${[stageWord(top.stage), part].filter(Boolean).join(", ")})`;
}

/** What a plus or minus sigma is against, for the cards. */
export const SIGMA_BASIS = "+σ: the pair's ratio beat its own two-year average pace. −σ: it fell short of it.";

// ── Sector correlation (Regime's sector map) ──

export interface PairCorr { source: string; target: string; corr: number }
export interface CorrRead { mean: number; std: number; n: number; label: string; level: "high" | "middle" | "low" | "very_low" }
/** The average and spread of the sector pairs' correlations: every pair read, none left out for being small. Null with none. */
export function averageCorrelation(pairs: readonly PairCorr[] | null | undefined): CorrRead | null {
  const xs = (pairs ?? []).map((p) => p.corr).filter(Number.isFinite);
  if (!xs.length) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length, std = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  const [level, label] = mean >= 0.7 ? ["high", "Sectors move together"] as const : mean >= 0.5 ? ["middle", "Sectors mostly move together"] as const
    : mean >= 0.3 ? ["low", "Sectors move somewhat apart"] as const : ["very_low", "Sectors move apart"] as const;
  return { mean, std, n: xs.length, level, label };
}

/** Signed percent, or "not read": a missing figure is never 0%. */
export const pctOrNotRead = (x: number | null | undefined, digits = 2): string => (x == null || !Number.isFinite(x) ? "not read" : `${x >= 0 ? "+" : ""}${x.toFixed(digits)}%`);

// ── One week against SPY, by kind of sector (the sector map's first tile) ──

export const CYCLICAL_SECTORS = ["tech", "comm", "disc", "fin", "ind", "mat"], DEFENSIVE_SECTORS = ["stap", "hlth", "util", "reit"];
/**
 * The two averages and nothing more. The tile used to name Risk-On, Risk-Off, Rotation or Defensive Tilt from hand-set
 * lines on this one week: on made-up markets with nothing in them it named one about half the time.
 */
export function weekAgainstSpy(sectors: ReadonlyArray<{ id: string; rs1w: number | null }>): { read: string; basis: string } {
  const of = (ids: string[]) => sectors.flatMap((s) => (ids.includes(s.id) && s.rs1w != null && Number.isFinite(s.rs1w) ? [s.rs1w] : []));
  const mean = (xs: number[]) => (xs.length ? pctOrNotRead(xs.reduce((a, b) => a + b, 0) / xs.length, 1) : "not read");
  const c = of(CYCLICAL_SECTORS), d = of(DEFENSIVE_SECTORS);
  return {
    read: `This week against SPY: cyclical sectors ${mean(c)}, defensive ${mean(d)}`,
    basis: `Averages over 5 sessions of ${c.length} of ${CYCLICAL_SECTORS.length} cyclical and ${d.length} of ${DEFENSIVE_SECTORS.length} defensive sector funds.`,
  };
}

// ── One day's cross-asset pattern (server/crossAsset.ts) in plain words: what the closes did, never a regime ──

export const DAY_PATTERN_WORDS: Record<string, string> = {
  "clean risk-on": "Stocks and credit up together", "suspicious rally": "Stocks up without credit", "risk-off": "Stocks and credit down, bonds up",
  "stagflation-flavor": "Stocks and bonds both down", "mixed regime": "No pattern fits",
};
