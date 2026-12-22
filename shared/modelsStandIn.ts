// shared/modelsStandIn.ts
//
// What each Models card is most likely to draw, before its read arrives, so the page holds that card's own height and
// nothing jumps when it lands (tests/ux/ux-audit.mjs layout shift; on a tablet in portrait the opening re-read, the Game
// plan and Plans vs outcome moved by 0.15 to 0.17 of the screen, over the 0.1 budget). The loading card
// (client/src/components/models/CardGhost.tsx) lays these examples out unseen and inert: only their
// height is used. Pure, so the choice is tested (tests/quant/models-stand-in.test.ts):
//   1. the state the card drew last on this device, in the same part of the same session day;
//   2. else, where Schwab is known not to be connected, the "not read" state;
//   3. else the state the Eastern clock gives.
import { buildOpeningView, type OpeningRecordSummary, type OpeningView } from "./openingRead";
import { FIXTURE_STATES, fixtureDate, openingFixture, type FixtureState } from "./openingReadFixture";
import { GAME_PLAN_FIXTURE_STATES, gamePlanFixture, scorecardFixture, type GamePlanFixtureState } from "./gamePlanFixture";
import type { GamePlan } from "./gamePlan";
import type { PlanView } from "./gamePlanRules";
import { buildScorecard, scorecardFace, type ScorecardView } from "./planScorecard";
import { etDate, etWallToEpochMs, isRegularSessionOpen, isTradingDay } from "./exchangeCalendar";

/** The card shapes kept on the device: card (and view) to the state it drew and when (phaseOf). */
export type ShapeMemory = Record<string, { s: string; d: string }>;
export const SHAPES_KEY = "bc-models-shapes";
export type ScoreShape = "empty" | "graded";
export const shapeId = (card: "opening" | "plan" | "score", view?: PlanView) => (view ? `${card}:${view}` : card);

export interface ShapeIn { memory: ShapeMemory; nowMs: number; /** false: Schwab is known not to be connected; null: not known yet. */ connected: boolean | null }

/** The part of the opening re-read's day the Eastern clock is in. */
export function clockPhase(nowMs: number): "before" | "rereading" | "locked" | "closed" {
  const day = etDate(nowMs), at = (nowMs - etWallToEpochMs(day, 0)) / 60_000;
  if (!isTradingDay(day) || (at >= 9 * 60 + 30 && !isRegularSessionOpen(nowMs))) return "closed";
  return at < 9 * 60 + 35 ? "before" : at < 10 * 60 ? "rereading" : "locked";
}
/** When a shape was drawn: a card drawn before the open says nothing about the same card at noon. */
export const phaseOf = (nowMs: number): string => `${etDate(nowMs)} ${clockPhase(nowMs)}`;
const remembered = <T extends string>(i: ShapeIn, id: string, known: readonly T[]): T | null => {
  const m = i.memory[id];
  return m && m.d === phaseOf(i.nowMs) && (known as readonly string[]).includes(m.s) ? (m.s as T) : null;
};

export type OpeningShape = FixtureState | "none";
export type PlanShape = GamePlanFixtureState;
/** The opening card's state: "none" is a card with no level read. */
export function openingShape(i: ShapeIn): OpeningShape {
  return remembered<OpeningShape>(i, shapeId("opening"), [...FIXTURE_STATES, "none"]) ?? (i.connected === false ? "none" : clockPhase(i.nowMs));
}
export function planShape(view: PlanView, i: ShapeIn): PlanShape {
  return remembered<PlanShape>(i, shapeId("plan", view), GAME_PLAN_FIXTURE_STATES) ?? (i.connected === false ? "not_read" : isRegularSessionOpen(i.nowMs) ? "ok" : "closed");
}
export function scoreShape(view: PlanView, i: ShapeIn): ScoreShape {
  return remembered<ScoreShape>(i, shapeId("score", view), ["empty", "graded"]) ?? "empty";
}

const NO_RECORD: OpeningRecordSummary = { sessions: 0, touches: 0, held: 0, broke: 0, rows: [], firstSession: null };
export function openingStandIn(shape: OpeningShape, nowMs: number): OpeningView {
  return shape === "none" ? buildOpeningView([], nowMs, { record: NO_RECORD, keptIn: "memory" }) : openingFixture(shape, fixtureDate(etDate(nowMs)), null);
}
export const planStandIn = (view: PlanView, shape: GamePlanFixtureState): GamePlan => gamePlanFixture(view, shape);
export const scoreStandIn = (view: PlanView, shape: ScoreShape, nowMs: number): ScorecardView => (shape === "graded" ? scorecardFixture(view, nowMs) : buildScorecard(view, [], nowMs, "memory", ""));

/** The shape a drawn card has, to keep: null when it is not one the stand-ins know. */
export function openingShapeOf(v: OpeningView, hasLevels: boolean): OpeningShape | null {
  if (!hasLevels) return "none";
  if (v.contextMissing.length && v.state === "rereading") return "context_missing";
  return (FIXTURE_STATES as readonly string[]).includes(v.state) ? (v.state as FixtureState) : null;
}
export const scoreShapeOf = (s: ScorecardView): ScoreShape => (scorecardFace(s).empty ? "empty" : "graded");

/** The memory out of its stored text: anything unreadable is no memory. */
export function parseShapes(raw: string | null): ShapeMemory {
  try {
    const x = JSON.parse(raw ?? "{}");
    return x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, v]: [string, any]) => v && typeof v.s === "string" && typeof v.d === "string")) as ShapeMemory : {};
  } catch { return {}; }
}
