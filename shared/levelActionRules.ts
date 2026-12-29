// shared/levelActionRules.ts
//
// Rule labels on levels: "rule: buy zone", "rule: sell zone", "rule: watch" (review item R-M10; owner decision of
// December 20, 2026, confirmed December 27, 2026: PERSONAL edition only). A label names what a written rule says about a
// level. It is not an instruction to a person, and the terminal places no orders.
//
// Every rule, number and word of the labels is here, hand-set and versioned: change one and bump its view's version, because
// each saved label and each count carries it. The words stay out of every other string: the Game plan's own text
// (shared/gamePlan.ts), Copy for AI, the Copy image picture and the Discord card never hold a label (tested in
// tests/quant/level-actions.test.ts). The server attaches the labels in the personal edition only
// (server/levelActions.ts); the client draws what it is given (client/src/components/models/LevelActionLabels.tsx).
//
// Which levels get one:
//   - Today: the 0DTE map's own zones (shared/odteMap.ts) and its turning point.
//   - Week: the Game plan's floor, ceiling and hold line, S&P 500 only, where they come from the Signals map (the
//     calming kind), and the hedging side from the same map (version 3; Heatseeker's before). A level on "the model's own
//     count" gets none, and neither does a week whose hedging side is not the Signals map's.
//   - Month, 3 Months and every other symbol: none.
// Pure, no I/O.

import { levelCalcName } from "./levelPlainName";
import type { GamePlan } from "./gamePlan";
import { planLevelSource, px, readWhen } from "./gamePlan";
import { TOUCH_AWAY_PTS } from "./gamePlanRules";
import type { MapZone, OdteMap } from "./odteMap";
import { etDate } from "./exchangeCalendar";

/** Each view's own version: a change to one view's rules leaves the other view's count running. */
export const LEVEL_ACTION_RULES_VERSION: Readonly<Record<"daily" | "weekly", string>> = Object.freeze({ daily: "2 (2026-12-27)", weekly: "3 (2026-12-28)" });
/** What version 3 changed, said in each Week label's detail. Labels saved under version 2 are never counted with these. */
export const WEEK_SIDE_RULE = "Which side dealer hedging is on comes from the Signals map of the week's expiry, the map the level itself comes from. Rules version 3 (December 28, 2026) changed this: before it the side was Heatseeker's own count of the plan's expiry. Labels saved under earlier versions are left out of this count.";
/** A zone's premise fails this share past its far edge (the 0DTE map's own fallback for its lower zone). Hand-set: 21 points at 7,000. */
export const FAIL_SHARE = 0.003;
/** The price is "at the turning point" within this many points of it (the level record's yardstick). */
export const AT_LEVEL_PTS = TOUCH_AWAY_PTS;
/** No rate is written until a label has been reached this many times (the desk's standing gate); counts only before. */
export const ACTION_RECORD_GATE = 50;
export const ACTION_FACE_WORDS = 40;

export type ActionKind = "buy" | "sell" | "watch";
export const ACTION_LABEL: Record<ActionKind, string> = { buy: "rule: buy zone", sell: "rule: sell zone", watch: "rule: watch" };
export type ActionRole = "floor" | "ceiling" | "pocket" | "hold";
const ROLE_NAME: Record<ActionRole, string> = { floor: levelCalcName("net-calming-below"), ceiling: levelCalcName("net-calming-above"), pocket: "Pocket", hold: levelCalcName("net-zero") };
export type ActionView = "daily" | "weekly";

/** What is counted: the side the price came from, the edge that counts as reached, and the close that breaks it. */
export interface ActionGrade { from: "above" | "below"; near: number; beyond: number }

export interface LevelAction {
  /** Stable id the counts are kept under: view, label and level ("weekly:buy:floor"). */
  ruleId: string;
  role: ActionRole;
  name: string;
  kind: ActionKind;
  label: string;
  low: number;
  high: number;
  /** Where the label's premise ends: a zone fails past it; a watch label's reading changes past it. */
  fails: { side: "under" | "over" | "through"; price: number } | null;
  /** The rule in one line. */
  rule: string;
  /** null: the price was already at or past the level when it was read, so it is not counted. */
  grade: ActionGrade | null;
}

export interface ActionCounts {
  /** Windows (sessions, weeks) the label was saved for. */
  saved: number;
  /** Of those, settled and counted. */
  settled: number;
  reached: number;
  held: number;
  /** Began at or past the level, or the settled bars were incomplete. */
  notCounted: number;
  waiting: number;
}
export type LevelActionRow = LevelAction & { record: string; related: string | null };

export interface LevelActions {
  version: string;
  view: ActionView;
  windowKey: string;
  state: "ok" | "none";
  /** Why there are no labels. */
  reason: string | null;
  from: string;
  readAtMs: number | null;
  nowMs: number;
  spot: number | null;
  rows: LevelAction[];
}
/** What the server attaches beside the plan (never inside its own fields). */
export type LevelActionsReply = Omit<LevelActions, "rows"> & { rows: LevelActionRow[] };

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const r2 = (x: number) => Math.round(x * 100) / 100;

/** The levels the model counted itself (not the Signals map's), from the plan's own source line; an unknown source is all of them. */
export function ownCountLevels(levelsFrom: string | null | undefined): ReadonlySet<string> {
  return new Set(planLevelSource(levelsFrom).own);
}

/** How the label is counted, from where the price was when it was read. */
function gradeOf(kind: ActionKind, low: number, high: number, spot: number, fails: LevelAction["fails"]): ActionGrade | null {
  if (spot > high + AT_LEVEL_PTS) return { from: "above", near: high, beyond: r2(kind === "buy" && fails ? fails.price : low * (1 - FAIL_SHARE)) };
  if (spot < low - AT_LEVEL_PTS) return { from: "below", near: low, beyond: r2(kind === "sell" && fails ? fails.price : high * (1 + FAIL_SHARE)) };
  return null;
}
function row(view: ActionView, role: ActionRole, kind: ActionKind, low: number, high: number, spot: number, fails: LevelAction["fails"], rule: string): LevelAction {
  const f = fails ? { ...fails, price: r2(fails.price) } : null;
  return { ruleId: `${view}:${kind}:${role}`, role, name: ROLE_NAME[role], kind, label: ACTION_LABEL[kind], low, high, fails: f, rule, grade: gradeOf(kind, low, high, spot, f) };
}

/** Which side of the turning point the price is on: the reading changes past it. */
function changesAt(turn: number | null, spot: number): LevelAction["fails"] {
  if (turn == null) return null;
  if (Math.abs(spot - turn) <= AT_LEVEL_PTS) return { side: "through", price: turn };
  return { side: spot > turn ? "under" : "over", price: turn };
}

const R = {
  buy: "Dealers are long gamma here, so hedging leans against a drop into this level.",
  sell: "Dealers are long gamma here, so hedging leans against a rise into this level.",
  hold: "A close through it changes which way dealer hedging pushes.",
  short: "Dealers are short gamma here, so hedging adds to moves and levels hold less often.",
  atTurn: "The price is at the turning point, so which way hedging pushes is not settled.",
  underTurn: "The price is under the turning point, so the zone rule does not apply.",
  crossFirst: "The turning point comes first, so hedging has already changed sides at this level.",
  past: "The price is already past this level, so its zone rule has failed.",
  pocketIn: "A short-gamma strike sits in this zone, so moves through it tend to speed up.",
  pocket: "Dealers are short gamma at this strike, so moves through it tend to speed up.",
} as const;

export interface ActionInputs {
  symbol: string;
  view: string;
  plan: GamePlan | null;
  /** Today only: the 0DTE map with its zones (personal edition), or why it was not read. */
  map?: OdteMap | null;
  mapReason?: string | null;
  nowMs: number;
}

/** The labels of one view, or why there are none; null where no label exists at all (Month, 3 Months, other symbols). */
export function buildLevelActions(i: ActionInputs): LevelActions | null {
  if (i.symbol !== "$SPX" || (i.view !== "daily" && i.view !== "weekly")) return null;
  const view: ActionView = i.view;
  const p = i.plan;
  const base: LevelActions = {
    version: LEVEL_ACTION_RULES_VERSION[view], view, windowKey: p?.window.key ?? "", state: "none", reason: null,
    from: view === "daily" ? "0DTE map" : "Signals map", readAtMs: p?.readAtMs ?? null, nowMs: i.nowMs, spot: p?.spot ?? null, rows: [],
  };
  const none = (reason: string): LevelActions => ({ ...base, reason });
  if (!p || p.view !== view || p.state === "not_read" || p.staleWeek) return none("levels not read");
  if (p.state === "stale") return none("the option chain is old");
  const own = ownCountLevels(p.levelsFrom);
  if (own.has("floor") && own.has("ceiling")) return none("floor and ceiling are the model's own count");
  return view === "daily" ? today(i, base, own) : week(p, base, own);
}

function week(p: GamePlan, base: LevelActions, own: ReadonlySet<string>): LevelActions {
  const none = (reason: string): LevelActions => ({ ...base, reason });
  const spot = p.spot;
  if (!fin(spot) || !(spot > 0)) return none("price not read");
  const sign = p.dealer.sign;
  if (p.dealer.expiry && (p.dealer.expiry < p.window.startIso || p.dealer.expiry > p.window.endIso)) return none("dealer sign is for another week's expiry");
  // Version 3: one source for the side, so one count never mixes the Signals map's with Heatseeker's.
  if (sign != null && p.dealer.from !== "map") return none("dealer sign is not from the Signals map");
  if (sign == null) return none("dealer sign not read");
  if (!p.hold || p.hold.kind !== "turning point" || !fin(p.hold.price) || own.has("turning point")) return none("turning point not read");
  const turn = p.hold.price;
  const floor = p.floor && !own.has("floor") ? p.floor.price : null;
  const ceiling = p.ceiling && !own.has("ceiling") ? p.ceiling.price : null;
  const change = changesAt(turn, spot);
  const out: LevelAction[] = [];
  const side = (role: "floor" | "ceiling", level: number) => {
    const zone = role === "floor" ? "buy" : "sell";
    const watch = (rule: string) => out.push(row("weekly", role, "watch", level, level, spot, change, rule));
    if (sign === -1) return watch(R.short);
    if (Math.abs(spot - turn) <= AT_LEVEL_PTS) return watch(R.atTurn);
    if (spot < turn) return watch(R.underTurn);
    if (role === "floor" ? spot < level : spot > level) return watch(R.past);
    // A floor under the turning point is reached only after dealer gamma has changed sign: the rule's own premise is gone.
    if (role === "floor" && level < turn) return watch(R.crossFirst);
    const fails: LevelAction["fails"] = role === "floor" ? { side: "under", price: Math.max(level * (1 - FAIL_SHARE), turn) } : { side: "over", price: level * (1 + FAIL_SHARE) };
    out.push(row("weekly", role, zone, level, level, spot, fails, zone === "buy" ? R.buy : R.sell));
  };
  if (fin(ceiling)) side("ceiling", ceiling);
  if (fin(floor)) side("floor", floor);
  out.push(row("weekly", "hold", "watch", turn, turn, spot, { side: "through", price: turn }, R.hold));
  return { ...base, state: "ok", rows: out };
}

function today(i: ActionInputs, base0: LevelActions, own: ReadonlySet<string>): LevelActions {
  const m = i.map ?? null;
  const base: LevelActions = { ...base0, readAtMs: m?.chainAsOfMs ?? null, spot: m && fin(m.spot) ? m.spot : null };
  const none = (reason: string): LevelActions => ({ ...base, reason });
  if (!m) return none(i.mapReason ?? "0DTE map not read");
  if (m.symbol !== "$SPX") return none("0DTE map not read");
  if (m.dataState === "no_gex") return none("0DTE map not priced");
  if (m.dataState === "stale") return none("the option chain is old");
  if (m.dataState === "stale_session" || m.session?.state === "closed") return none("the session is closed");
  // The map must be for the plan's own session: another day's zones are not today's.
  if (m.expiry !== i.plan!.window.startIso || m.dateEt !== etDate(i.nowMs)) return none("the 0DTE map is another session's");
  if (!m.zones) return none("0DTE zones not read");
  if (!fin(m.spot) || !(m.spot > 0)) return none("price not read");
  if (m.band.atSpot === "indeterminate") return none("dealer sign not read");
  const spot = m.spot;
  const short = m.band.atSpot === "short";
  const turn = fin(m.landmarks.flip) ? m.landmarks.flip : null;
  // Where dealer gamma changes sign on each side of the price: the nearest of the map's crossings and its turning point.
  const edges = [m.band.low, m.band.high, turn].filter(fin);
  const lows = edges.filter((x) => x <= spot), highs = edges.filter((x) => x > spot);
  const lowEdge = lows.length ? Math.max(...lows) : null;
  const highEdge = highs.length ? Math.min(...highs) : null;
  const nearest = edges.length ? edges.reduce((a, b) => (Math.abs(b - spot) < Math.abs(a - spot) ? b : a)) : null;
  const atTurn = nearest != null && Math.abs(spot - nearest) <= AT_LEVEL_PTS;
  const change = changesAt(nearest, spot);
  // The map builds its upper zone from a short-gamma strike when there is one: such a zone is never a buy or sell zone.
  const pockets = m.zones.filter((z) => z.kind === "no-trade");
  const hasPocket = (z: MapZone) => m.strikes.some((s) => s.gexPct < 0 && s.strike >= z.low && s.strike <= z.high) || pockets.some((q) => q.low <= z.high && q.high >= z.low);
  const out: LevelAction[] = [];
  const zone = (z: MapZone) => {
    if (z.kind === "no-trade") { out.push(row("daily", "pocket", "watch", z.low, z.high, spot, change, R.pocket)); return; }
    const role = z.kind === "dip" ? "floor" : "ceiling";
    if (own.has(role)) return;
    const watch = (rule: string) => out.push(row("daily", role, "watch", z.low, z.high, spot, change, rule));
    if (short) return watch(R.short);
    if (atTurn) return watch(R.atTurn);
    if (role === "floor" ? spot < z.low : spot > z.high) return watch(R.past);
    if (hasPocket(z)) return watch(R.pocketIn);
    // Any part of the zone past the sign change is outside the rule.
    if (role === "floor" ? lowEdge != null && z.low < lowEdge : highEdge != null && z.high > highEdge) return watch(R.crossFirst);
    const fails: LevelAction["fails"] = role === "floor"
      ? { side: "under", price: Math.max(z.invalidation ?? z.low * (1 - FAIL_SHARE), lowEdge ?? -Infinity) }
      : { side: "over", price: Math.min(z.invalidation ?? z.high * (1 + FAIL_SHARE), highEdge ?? Infinity) };
    out.push(row("daily", role, role === "floor" ? "buy" : "sell", z.low, z.high, spot, fails, role === "floor" ? R.buy : R.sell));
  };
  const order: MapZone["kind"][] = ["fade", "dip", "no-trade"];
  for (const k of order) for (const z of m.zones.filter((x) => x.kind === k).slice(0, 1)) zone(z);
  if (turn != null) out.push(row("daily", "hold", "watch", turn, turn, spot, { side: "through", price: turn }, R.hold));
  return out.length ? { ...base, state: "ok", rows: out } : none("the 0DTE map names no zone");
}

// ── Counting ────────────────────────────────────────────────────────────────

export interface ActionBar { high: number; low: number; close: number }
/**
 * One label over its window's settled bars, in order (1-minute bars for Today, daily bars for the Week), all of them
 * after the label was saved. Reached: a bar traded at the near edge. Held: from that bar on, no bar closed past
 * `beyond`. null for held when it was not reached.
 */
export function gradeAction(g: ActionGrade, bars: readonly ActionBar[]): { reached: boolean; held: boolean | null } {
  const up = g.from === "below";
  const at = bars.findIndex((b) => (up ? b.high >= g.near : b.low <= g.near));
  if (at < 0) return { reached: false, held: null };
  return { reached: true, held: !bars.slice(at).some((b) => (up ? b.close > g.beyond : b.close < g.beyond)) };
}

const times = (n: number) => `${n} time${n === 1 ? "" : "s"}`;
/** A label's record in words: counts only under the gate, and a rate never without its n. */
export function actionRecordText(c: ActionCounts | null, view: ActionView): string {
  const word = view === "daily" ? "session" : "week";
  const windows = (n: number) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (!c || !c.settled) {
    const parts = [c?.waiting ? `${windows(c.waiting)} saved and waiting to settle` : "", c?.notCounted ? `${windows(c.notCounted)} not counted` : ""].filter(Boolean);
    return `No record yet${parts.length ? ` (${parts.join("; ")})` : ""}.`;
  }
  const lead = `Record: ${windows(c.settled)} settled, reached ${times(c.reached)}, held ${c.held}`;
  const rate = c.reached >= ACTION_RECORD_GATE ? ` (${Math.round((c.held / c.reached) * 100)}%, n=${c.reached})` : "";
  const gate = c.reached >= ACTION_RECORD_GATE ? "" : ` Counts only until it is reached ${ACTION_RECORD_GATE} times.`;
  return `${lead}${rate}${c.notCounted ? `; ${c.notCounted} not counted` : ""}.${gate}`;
}

// ── Words ───────────────────────────────────────────────────────────────────

export const actionLevelText = (a: Pick<LevelAction, "low" | "high">) => (px(a.low) === px(a.high) ? px(a.low) : `${px(a.low)}–${px(a.high)}`);
export function actionFailText(a: Pick<LevelAction, "kind" | "fails">): string | null {
  return a.fails ? `${a.kind === "watch" ? "changes" : "fails"} ${a.fails.side} ${px(a.fails.price)}` : null;
}
export const ACTION_NOTE = "A rule about a level, not an instruction. The terminal places no orders.";
/** The heading and its source line, or the one line when there are no labels. */
export function actionHead(a: Pick<LevelActions, "state" | "reason" | "from" | "readAtMs" | "nowMs">): { title: string; sub: string } {
  return a.state === "ok"
    ? { title: "Rule labels", sub: `${a.from} ${readWhen(a.readAtMs, a.nowMs, "")}` }
    : { title: "No rule labels", sub: a.reason ?? "not read" };
}
/** Every word on the face, in order (the 40-word budget reads this). */
export function actionFaceText(a: Omit<LevelActions, "rows"> & { rows: readonly LevelAction[] }): string {
  const h = actionHead(a);
  return [h.title, h.sub, ...a.rows.flatMap((r) => [r.name, actionLevelText(r), r.label, actionFailText(r) ?? ""])].filter(Boolean).join(" ");
}
/** What a tap opens: the rule, its limit, how it is counted. */
export function actionDetail(a: LevelAction, view: ActionView): string[] {
  const lim = a.fails == null ? null : a.kind === "watch"
    ? `The reading changes ${a.fails.side === "through" ? "on a close through" : a.fails.side} ${px(a.fails.price)}, where dealer gamma changes sign.`
    : `The rule fails on a close ${a.fails.side} ${px(a.fails.price)}.`;
  const bars = view === "daily" ? "1-minute" : "daily";
  const counted = a.grade
    ? `Counted from settled ${bars} bars: reached at ${px(a.grade.near)}; held when no close from then on is ${a.grade.from === "above" ? "under" : "over"} ${px(a.grade.beyond)}.`
    : "Not counted from this read: the price is at or past the level.";
  return [a.rule, lim, counted, view === "weekly" ? WEEK_SIDE_RULE : null].filter((x): x is string => !!x);
}
