// The Game plan's held build, and the cards that keep old data after a failed read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { heldBuild } from "../../server/heldBuild";
import { keptRead } from "../../shared/keptRead";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { FIXTURE_STATES, fixtureDate, openingFixture } from "../../shared/openingReadFixture";
import { faceText as openingText, openingFace } from "../../shared/openingRead";
import { GAME_PLAN_FIXTURE_STATES, gamePlanFixture } from "../../shared/gamePlanFixture";
import { faceText as planText, gamePlanFace } from "../../shared/gamePlan";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const NOW = Date.parse("2026-12-28T00:00:00Z"); // 7:00 PM ET on December 27, 2026

test("a build longer than the hold is held from its finish, and overlapping requests share it", async () => {
  let now = 0, builds = 0;
  let finish: (v: string) => void = () => {};
  const get = heldBuild<string, string>(60_000, () => now);
  const build = () => { builds++; return new Promise<string>((r) => { finish = r; }); };
  const a = get("daily", build);
  now = 40_000;
  const b = get("daily", build);
  assert.equal(builds, 1);
  now = 70_000; finish("plan");
  assert.deepEqual(await Promise.all([a, b]), ["plan", "plan"]);
  now = 129_999;
  assert.equal(await get("daily", build), "plan");
  assert.equal(builds, 1);
  now = 130_000;
  void get("daily", build);
  assert.equal(builds, 2);
});

test("a failed build is not held, and each view has its own", async () => {
  const get = heldBuild<string, string>(60_000, () => 0);
  await assert.rejects(get("daily", async () => { throw new Error("no chain"); }), /no chain/);
  assert.equal(await get("daily", async () => "ok"), "ok");
  assert.equal(await get("weekly", async () => "week"), "week");
  assert.match(src("server/gamePlan.ts"), /heldBuild<PlanView, GamePlan>\(PLAN_CACHE_MS\)/);
});

test("kept data says the update failed, the time of the data shown, and the reason", () => {
  const at = NOW - 10 * 60_000;
  assert.equal(keptRead({ failed: null, readAtMs: at, nowMs: NOW, faceText: "" }), null);
  const k = keptRead({ failed: "503: the chain was not read", readAtMs: at, nowMs: NOW, faceText: "Game plan" })!;
  assert.equal(k.chip, "update failed, shows 6:50 PM ET");
  assert.equal(k.line, "The newest read failed: 503: the chain was not read. The data shown is from 6:50 PM ET. It is asked again by itself.");
  const late = keptRead({ failed: "no answer in 25 seconds. It is asked again by itself.", readAtMs: NOW - 86_400_000, nowMs: NOW, faceText: "" })!;
  assert.match(late.line, /Dec 26, 2026/);
  assert.equal(late.line.split("asked again").length, 2);
  assert.equal(keptRead({ failed: "x", readAtMs: null, nowMs: NOW, faceText: "" })!.chip, "update failed");
});

test("with the chip every state of both cards stays inside the word budget", () => {
  const faces: string[] = [];
  for (const s of FIXTURE_STATES) faces.push(openingText(openingFace(openingFixture(s, fixtureDate("2026-12-28"), null), null)));
  for (const v of ["daily", "weekly", "monthly", "quarterly"] as const) for (const s of GAME_PLAN_FIXTURE_STATES) faces.push(planText(gamePlanFace(gamePlanFixture(v, s))));
  // The largest worst case the cards' own tests allow leaves two words.
  faces.push(Array.from({ length: CARD_WORD_BUDGET - 3 }, () => "word").join(" "));
  for (const faceText of faces) for (const readAtMs of [NOW, NOW - 86_400_000]) {
    const k = keptRead({ failed: "x", readAtMs, nowMs: NOW, faceText })!;
    assert.ok(wordCount(`${faceText} Details ${k.chip}`) <= CARD_WORD_BUDGET, `${faceText} + ${k.chip}`);
  }
});

test("the three cards draw the chip and carry the reason in Details, and the scan's fixtures cannot end a shard", () => {
  for (const [f, id] of [["OpeningReadCard", "opening-read-kept"], ["GamePlanCard", "game-plan-kept"], ["PlanScorecardCard", "scorecard-kept"]]) {
    const s = src(`client/src/components/models/${f}.tsx`);
    assert.match(s, new RegExp(`data-testid="${id}"`), f);
    assert.match(s, /kept\.line/, f);
  }
  const scan = src("tests/ux/phone-layout-scan.mjs");
  const bare = scan.split("\n").filter((l) => /\bctx\.route\(/.test(l) && /route\) => json\(|route\.fetch/.test(l));
  assert.deepEqual(bare, []);
  for (const p of ["/api/chain-audit", "/api/desk/board", "/api/vol-calendar", "/api/insiders"]) assert.ok(scan.includes(`guardRoute(ctx, (u) => u.pathname === "${p}"`), p);
});
