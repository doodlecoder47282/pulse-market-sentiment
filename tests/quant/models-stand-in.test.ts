// tests/quant/models-stand-in.test.ts: the state each Models card holds its room for while it reads (shared/modelsStandIn.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FIXTURE_STATES, fixtureDate, openingFixture } from "../../shared/openingReadFixture.ts";
import { GAME_PLAN_FIXTURE_STATES } from "../../shared/gamePlanFixture.ts";
import { openingFace } from "../../shared/openingRead.ts";
import { scorecardFace } from "../../shared/planScorecard.ts";
import { clockPhase, openingShape, openingShapeOf, openingStandIn, parseShapes, phaseOf, planShape, planStandIn, scoreShape, scoreShapeOf, scoreStandIn, shapeId } from "../../shared/modelsStandIn.ts";

const at = (iso: string) => Date.parse(iso);
const TUE = "2026-12-15"; // a regular session, Eastern Standard Time
const NOON = at(`${TUE}T12:00:00-05:00`);

test("the clock picks the opening card's state when nothing else is known", () => {
  const phase = (t: string, d = TUE) => clockPhase(at(`${d}T${t}:00-05:00`));
  assert.deepEqual(["08:00", "09:34", "09:35", "09:59", "10:00", "15:59", "16:00"].map((t) => phase(t)), ["before", "before", "rereading", "rereading", "locked", "locked", "closed"]);
  assert.equal(phase("12:00", "2026-12-19"), "closed", "a Saturday");
  assert.equal(phase("14:00", "2026-12-24"), "closed", "a half day after 1:00 PM");
  assert.equal(planShape("daily", { memory: {}, nowMs: NOON, connected: true }), "ok");
  assert.equal(planShape("daily", { memory: {}, nowMs: at(`${TUE}T20:00:00-05:00`), connected: null }), "closed");
});

test("without Schwab the cards hold the room of their not-read state; the state drawn last comes first", () => {
  const off = { memory: {}, nowMs: NOON, connected: false };
  assert.equal(openingShape(off), "none");
  assert.equal(planShape("weekly", off), "not_read");
  assert.equal(scoreShape("weekly", off), "empty");
  const d = phaseOf(NOON), memory = { opening: { s: "moved", d }, "plan:weekly": { s: "stale", d }, "score:weekly": { s: "graded", d } };
  assert.equal(openingShape({ ...off, memory }), "moved");
  assert.equal(planShape("weekly", { ...off, memory }), "stale");
  assert.equal(planShape("daily", { ...off, memory }), "not_read", "each view has its own");
  assert.equal(scoreShape("weekly", { ...off, memory }), "graded");
});

test("a state drawn earlier in the day, on another day or unknown is not used", () => {
  for (const x of [{ s: "before", d: phaseOf(at(`${TUE}T09:00:00-05:00`)) }, { s: "moved", d: phaseOf(NOON - 86_400_000) }, { s: "nonsense", d: phaseOf(NOON) }])
    assert.equal(openingShape({ memory: { [shapeId("opening")]: x }, nowMs: NOON, connected: true }), "locked");
  for (const raw of [null, "", "{", "[]", "3", '{"opening":4}', '{"opening":{"s":1,"d":"x"}}']) assert.deepEqual(parseShapes(raw), {});
});

test("every state's example draws, and is recognized as that state", () => {
  const day = fixtureDate(TUE);
  for (const s of FIXTURE_STATES) {
    const v = openingFixture(s, day, null), stand = openingStandIn(s, NOON);
    assert.equal(openingShapeOf(v, openingFace(v, null).levels.length > 0), s);
    assert.deepEqual(openingFace(stand, null).chips.length, openingFace(v, null).chips.length, s);
  }
  for (const t of ["08:00", "12:00", "20:00"]) {
    const none = openingStandIn("none", at(`${TUE}T${t}:00-05:00`));
    assert.equal(openingFace(none, null).levels.length, 0, "no level is read");
    assert.equal(openingShapeOf(none, false), "none");
  }
  for (const v of ["daily", "weekly", "monthly", "quarterly"] as const) {
    for (const s of GAME_PLAN_FIXTURE_STATES) assert.equal(planStandIn(v, s).state, s, `${v} ${s}`);
    for (const s of ["empty", "graded"] as const) assert.equal(scoreShapeOf(scoreStandIn(v, s, NOON)), s);
    assert.ok(scorecardFace(scoreStandIn(v, "empty", NOON)).empty);
  }
});

test("the loading cards say nothing to Copy for AI and carry no ids, and no block as tall as a chart sits above the cards", () => {
  const src = (f: string) => readFileSync(new URL(`../../client/src/components/${f}`, import.meta.url), "utf8");
  const ghost = src("models/CardGhost.tsx");
  for (const w of ["AiContextNone", '"inert"', 'aria-hidden="true"', "invisible", "removeAttribute"]) assert.ok(ghost.includes(w), w);
  for (const f of ["OpeningReadCard", "GamePlanCard", "PlanScorecardCard"]) assert.match(src(`models/${f}.tsx`), /<CardGhost [\s\S]*standIn/);
  const panel = src("ModelsPanel.tsx"), status = panel.slice(panel.indexOf("export function ModelsStatus"), panel.indexOf("function NotBuiltBox"));
  assert.ok(status.length > 200 && !/Skeleton|h-\[\d/.test(status));
});
