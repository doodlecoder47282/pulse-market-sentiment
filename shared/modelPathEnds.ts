// shared/modelPathEnds.ts
//
// Where the three Models paths end (owner, 2026-12-07: "end at the priced move so the lines match the odds;
// far levels stay as marked levels"). Pure, so the rule is tested.
//
// Before this the lines ended on levels (bull: upside target or ceiling; base: strongest pin or turning
// point; bear: downside target or floor) while the odds printed beside them were for other prices: a close
// one priced move above the price, in between, or one below. Seen live the same day with a priced move of
// 51 points: the lines ended 112, 49 and 23 points past it.
//
// The rule now, for every view (day, week, month, quarter):
//   bull path  ends at the price plus one move      = audit.scenarioTargets.bull
//   base path  ends at the price                    = audit.scenarioTargets.base
//   bear path  ends at the price minus one move     = audit.scenarioTargets.bear
// "One move" is the view's expected move (shared/horizonExpectedMove.ts): priced from options when they are
// in, an estimate from the VIX (the fear gauge) when they are not. With neither there is no move and no path.
// The odds beside each line are the odds of the graded event at that same price (server/calibration.ts):
// bull = a close at or above the bull end, bear = a close at or below the bear end, base = neither, which is
// a close between the two ends. The base line is drawn flat at the price because that is the centre of that range
// and the base target the record has always stored. No level is a path end any more: levels are marked
// lines, and one that sits past the move says by how much.
//
// Between the start and the end a path is a straight line. Nothing estimates the points in between.

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** Marker carried by every horizon built on this rule. Version 1 (unmarked) ended the paths on levels. */
export const PATH_END_RULE = "priced-move" as const;
export const PATH_END_RULE_VERSION = 2;
export interface PathEndRule { rule: typeof PATH_END_RULE; version: number }
export const pathEndRule = (): PathEndRule => ({ rule: PATH_END_RULE, version: PATH_END_RULE_VERSION });

export type PathKind = "bull" | "base" | "bear";
export interface PathTargets { bull: number; base: number; bear: number }
export interface PathWaypoint { label: string; t: number; price: number }
export interface BuiltPath {
  kind: PathKind;
  name: string;
  /** Null: the odds were not read. */
  probability: number | null;
  target: number;
  waypoints: PathWaypoint[];
  color: PathKind;
  region: { lo: number | null; hi: number | null };
}

const priceText = (n: number): string => (n >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));

/** A waypoint label with any price taken off its end: "CLOSE 7,486" is "CLOSE", "FRI 12/11 7,176" is "FRI 12/11". */
export function waypointDay(label: string): string {
  const m = /^(.*\S)\s+\d[\d,]*(?:\.\d+)?$/.exec(String(label ?? "").trim());
  return m ? m[1] : String(label ?? "").trim();
}

/** True when the three ends are usable: finite, bear under base under bull. */
export function usableTargets(t: Partial<PathTargets> | null | undefined): t is PathTargets {
  return !!t && fin(t.bull) && fin(t.base) && fin(t.bear) && t.bull > t.base && t.base > t.bear;
}

/**
 * The three paths for one view. `labels` are the time steps (the first is now, the last is the end of the
 * view); the last label carries the path's end price, as it always has ("FRI 12/11 7,300"), which the weekly
 * event band and the time axis both strip. `probs` are whole percentages (audit.scenarioProb).
 */
export function pathsAtPricedMove(i: {
  spot: number;
  targets: PathTargets;
  labels: readonly string[];
  probs: { bull: number; base: number; bear: number } | null;
}): BuiltPath[] {
  const n = i.labels.length;
  const line = (kind: PathKind): BuiltPath => {
    const end = i.targets[kind];
    const waypoints: PathWaypoint[] = i.labels.map((d, k) => {
      const t = k / Math.max(1, n - 1);
      return { label: k === n - 1 ? `${waypointDay(d)} ${priceText(end)}` : d, t, price: k === 0 ? i.spot : k === n - 1 ? end : i.spot + (end - i.spot) * t };
    });
    return {
      kind,
      name: kind === "base" ? "BASE" : kind === "bull" ? "BULL" : "BEAR",
      probability: i.probs ? i.probs[kind] / 100 : null,
      target: end,
      waypoints,
      color: kind,
      // The close range the odds are for: at or above the bull end, at or below the bear end, between the two.
      region: kind === "bull" ? { lo: i.targets.bull, hi: null } : kind === "bear" ? { lo: null, hi: i.targets.bear } : { lo: i.targets.bear, hi: i.targets.bull },
    };
  };
  return [line("base"), line("bull"), line("bear")];
}

export interface LegacyHorizonLike {
  spot: number;
  pathEnds?: PathEndRule | null;
  paths: Array<{ kind: PathKind; waypoints: PathWaypoint[]; probabilitySource?: string; [k: string]: unknown }>;
  audit: {
    scenarioProb: { bull: number; base: number; bear: number };
    scenarioProbSource?: string;
    scenarioTargets?: Partial<PathTargets> | null;
    closeTargets?: unknown;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

/**
 * A horizon saved before this rule (no marker) redrawn on it, from figures it already holds: its price, its
 * scenario targets and its odds. Used when a stored build is served, so an old copy never shows lines that
 * end on levels beside words that say they end at the move. A horizon that already carries the marker, or
 * one without usable targets, is returned as it came.
 */
export function upgradeLegacyPaths<T extends LegacyHorizonLike>(h: T): T {
  if (!h || h.pathEnds?.rule === PATH_END_RULE) return h;
  const t = h.audit?.scenarioTargets;
  if (!usableTargets(t) || !Array.isArray(h.paths) || h.paths.length === 0) return h;
  const longest = h.paths.reduce((a, b) => (a.waypoints.length >= b.waypoints.length ? a : b));
  const labels = longest.waypoints.map((w) => waypointDay(w.label));
  if (labels.length < 2) return h;
  const targets = { bull: t.bull, base: t.base, bear: t.bear };
  const source = h.audit.scenarioProbSource ?? h.paths[0]?.probabilitySource;
  const paths = pathsAtPricedMove({ spot: h.spot, targets, labels, probs: h.audit.scenarioProb }).map((p) => ({
    ...p,
    probabilitySource: source,
    probabilityEvent: pathEventText(p.kind, targets),
  }));
  const pr = h.audit.scenarioProb;
  // pTouch and pCloseBeyond are not carried over: the stored ones were for the old level-based ends, and a
  // stored copy has no option curve to tell whether the touch rule of thumb applies at the new ends. So a
  // redrawn copy shows no touch figure, which is the honest state.
  return {
    ...h,
    pathEnds: pathEndRule(),
    paths,
    audit: { ...h.audit, closeTargets: { bull: { price: targets.bull, prob: pr.bull }, base: { price: targets.base, prob: pr.base }, bear: { price: targets.bear, prob: pr.bear } } },
  } as T;
}

/** The event a path's odds are for, in the server's technical words (kept behind the tap). */
export function pathEventText(kind: PathKind, t: PathTargets): string {
  return kind === "bull" ? `close >= ${t.bull} (the bull path's end: the price plus one expected move)`
    : kind === "bear" ? `close <= ${t.bear} (the bear path's end: the price minus one expected move)`
    : `close between ${t.bear} and ${t.bull} (neither; the base path is drawn flat at the price, ${t.base})`;
}
