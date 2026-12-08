// shared/engineTypes.ts
//
// The typed output of the price physics engine (docs/PHYSICS_ENGINE_SPEC.md), served by
// GET /api/models/engine?symbol=SPX. One interface for every reader: the Models tab's "Physics engine (in
// testing)" block today, and the Models chart later, which can draw the engine's envelopes from
// `horizons[].engine` (q10..q90 by `targetDate`) beside the option-priced ranges. Types only, no logic.

/** Rules version: any change of a hand-set number or a method starts a new replay and a new record. */
export const ENGINE_RULES_VERSION = "2026.12.07-2";

/** Horizons in trading sessions after the anchor close: 1 day, 1 week, 1 month, 3 months. */
export const ENGINE_HORIZONS = [1, 5, 21, 63] as const;
export type EngineHorizonDays = (typeof ENGINE_HORIZONS)[number];

export interface EngineBar { date: string; open: number; high: number; low: number; close: number; volume?: number | null }

export interface FiveMarksT { q10: number; q25: number; q50: number; q75: number; q90: number }

/** One version's record on the history replay at one horizon. Shares are 0..1. */
export interface RangeScore {
  /** Forecast days replayed. */
  days: number;
  /** Separate stretches: days / horizon, whole part (neighbouring days overlap). */
  separate: number;
  in80: number;
  in50: number;
  /** Close below the 10% mark, and above the 90% mark: each should be about 1 in 10. */
  below10: number;
  above90: number;
  /** Mean interval score of the 80% band, in log units: width + (2 / 0.2) x the miss. Lower is better. */
  is80: number;
  is50: number;
  /** The same coverage in the earlier and the later half of the replay. */
  halves: Array<{ firstDate: string; lastDate: string; days: number; separate: number; in80: number; in50: number }>;
}

/** Paired comparison of interval scores, version A minus version B, per forecast day. */
export interface PairedComparison {
  days: number;
  meanDiff: number;
  /** The larger of the Newey-West and the block-bootstrap standard errors (the more careful one). */
  se: number;
  seNeweyWest: number;
  seBootstrap: number;
  t: number;
  /** Mean difference in the earlier and the later half. */
  halves: [number, number];
  /** A is better: mean difference below 0 by at least two standard errors, and below 0 in both halves. */
  better: boolean;
}

export interface TouchBucket {
  lo: number;
  hi: number;
  tries: number;
  meanStated: number;
  touched: number;
  /** Within two standard errors of the stated odds; null under 40 tries (not judged). */
  withinTwoSe: boolean | null;
}

export type TouchMethod = "reflection" | "history";

export interface TouchScore {
  method: TouchMethod;
  /** Tries: one level per non-overlapping block, the distance cycling through a fixed list and the side alternating. */
  tries: number;
  buckets: TouchBucket[];
  /** Mean squared gap between stated odds and what happened. Lower is better. */
  brier: number;
  passes: boolean;
  why: string | null;
}

export interface HorizonReplay {
  h: EngineHorizonDays;
  /** Which engine version the live ranges use at this horizon: swing size from the fixed 59-change window, or from the regime alarm's baseline. */
  shown: "history_e0" | "history_adaptive";
  engine: RangeScore;
  baseline: RangeScore;
  adaptive: RangeScore;
  /** The engine with history's own drift left in (not centred): reported only. */
  withDrift: RangeScore;
  vsBaseline: PairedComparison;
  adaptiveVsFixed: PairedComparison;
  gate: {
    coverage: boolean;
    tails: boolean;
    beatsBaseline: boolean;
    /** False at 3 months: too few separate stretches for a verdict (the spec's 90-day rule). */
    verdictGiven: boolean;
    passes: boolean;
    reasons: string[];
  };
  touch: {
    reflection: TouchScore; history: TouchScore; shown: TouchMethod | null; why: string | null;
    /** Calibration of the finish-beyond odds on the same tries (the close at the end of the horizon beyond the level). */
    finishReflection: TouchScore; finishHistory: TouchScore;
    /** Finish-beyond odds are shown beside the touch odds only when the shown method's finish odds passed too. */
    finishShown: boolean;
  };
}

export interface TerrainReplay {
  tested: boolean;
  why: string | null;
  volumeFrom: string;
  slope: { state: "passed" | "failed" | "too few"; slopeEarly: number | null; tEarly: number | null; slopeLate: number | null; tLate: number | null; nEarly: number; nLate: number; why: string | null } | null;
  candidates: Array<{ eta: number; h: number; vsZero: PairedComparison | null }>;
  /** The exponent applied to the live ranges. Always 0 in v1: a non-zero exponent needs the grid solver, not built. */
  etaKept: number;
  /** Both terrain tests passed on this history, but v1 does not apply the terrain (see etaKept). */
  passedNotApplied: boolean;
}

export interface RegimeReplay {
  /** Days on which the size sums ran over the stored history. */
  daysMonitored: number;
  signals: number;
  daysPerSignal: number | null;
  /** The same changes in a seeded random order (clustering removed): signals there are false alarms. */
  shuffledSignals: number;
  shuffledDaysPerSignal: number | null;
  /** Days beyond 3 robust swing sizes, and their share of the days judged. */
  outlierDays: number;
  outlierShare: number | null;
  /** The most recent signals, newest last. */
  recent: Array<{ changeDate: string; signalDate: string; direction: "grew" | "shrank" }>;
}

export interface ReplaySummary {
  rules: string;
  symbol: string;
  bars: number;
  firstDate: string;
  lastDate: string;
  years: number;
  ranAtMs: number;
  runtimeMs: number;
  passRule: string[];
  horizons: HorizonReplay[];
  regime: RegimeReplay;
  terrain: TerrainReplay;
}

export interface EngineLevelOdds {
  kind: string;
  name: string;
  price: number;
  side: "above" | "below";
  /** Distance from the anchor close, percent of it. */
  distancePct: number;
  /** Chance of trading there at least once by the target close (0..1); null when no method passed. */
  touch: number | null;
  /** Chance of the target close being beyond it (0..1). */
  finish: number | null;
  method: TouchMethod | null;
  /** True when today's range (session trading) has already reached the level. */
  reachedToday: boolean;
  /** Past days (history) behind the figure, and separate stretches. */
  n: number;
  separate: number;
  /** Replayed tries the shown method's calibration was checked on. */
  tries: number;
  words: string;
}

export interface EngineHorizonView {
  h: EngineHorizonDays;
  label: string;
  /** The close the range is for (New York date). */
  targetDate: string;
  /** The engine's range (shown version), and the plain bell-curve range from the last 60 closes beside it. */
  engine: FiveMarksT;
  baseline: FiveMarksT;
  sigmaDaily: number;
  /** Past days behind the history range, and separate stretches. */
  n: number;
  separate: number;
  rangeLine: string;
  levels: EngineLevelOdds[];
  touchShown: TouchMethod | null;
  touchLine: string;
  replay: { passes: boolean; verdictGiven: boolean; line: string; /** "passing on 2,197 days" and the like, for a compact row. */ short: string };
  record: { graded: number; line: string };
  /**
   * True once the target close has passed and the bars do not hold it yet (after 4:00 PM Eastern, 1:00 PM on
   * an early close, until the closing bar is stored): the outcome is decided, so the range and odds are not
   * shown (levels empty, rangeLine says so) and no record row is saved for it.
   */
  ended: boolean;
  /** "Today's close is in; the next 1-day range appears once the closing bar is stored." Null while open. */
  endedLine: string | null;
}

export interface EngineRegimeView {
  state: "steady" | "changed" | "provisional" | "unknown";
  /** Most recent change date (New York date) the size chart estimated, and which way. */
  changeDate: string | null;
  direction: "grew" | "shrank" | null;
  baselineStart: string | null;
  baselineDays: number;
  /** Root mean square and robust swing size of the baseline, per day (log units). */
  sigmaDaily: number | null;
  sigmaRobust: number | null;
  lastOutlierDate: string | null;
  line: string;
  alarmLine: string;
}

export interface EngineView {
  state: "ok" | "warming" | "unavailable";
  reason: string | null;
  symbol: "SPX";
  rules: string;
  /** When this answer was put together (epoch ms). */
  readAtMs: number;
  /** The settled close every range and odds start from. */
  anchorDate: string | null;
  anchorClose: number | null;
  dataSpan: { firstDate: string; lastDate: string; bars: number; years: number; source: "schwab" } | null;
  regime: EngineRegimeView | null;
  horizons: EngineHorizonView[];
  terrainLine: string | null;
  replay: { ranAtMs: number; runtimeMs: number; passRule: string[] } | null;
  /** Where the history test stands on the server. */
  replayStatus: { state: "not_started" | "running" | "failed" | "done"; reason: string | null };
  limits: string[];
}
