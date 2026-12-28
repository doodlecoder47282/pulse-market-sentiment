// Two sentences on one screen may say opposite things about dealer hedging only when they count different options, and then
// each names its own (December 28, 2026: 3 Months said "Long gamma: moves tend to slow" over "dealer hedging adds to moves here").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gatherInputs, type GamePlanDeps } from "../../server/gamePlan";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { buildGamePlan, gamePlanDetails, gamePlanFace } from "../../shared/gamePlan";
import type { PlanView } from "../../shared/gamePlanRules";
import { hedgingHere, sideSetWords, type SideSet } from "../../shared/modelPlainWords";
import { readModel } from "../../shared/plainReads";
import { todayPlan } from "../../shared/todayPlan";

const NOW = etWallToEpochMs("2026-12-23", 11 * 60);
type Heat = 1 | -1 | null | "down";
function deps(view: PlanView, expiry: string, zone: string, sideSet: SideSet | null, heat: Heat): GamePlanDeps {
  const h = { spot: 7463.54, targetIso: view === "weekly" ? "2026-12-24" : expiry, levels: [{ kind: "zeroGamma", price: 7464.43 }], sideSet, levelSource: sideSet?.from === "map" ? { view: "week", expiry: sideSet.expiry, shared: ["turning point"], own: [], readAtMs: NOW - 60_000 } : null,
    audit: { asOf: NOW / 1000, gammaZone: zone, expectedMove: { source: "implied-atm", expiry } }, chainAsOfMs: NOW };
  return {
    models: async () => ({ data: { session: "live", horizons: { [view]: h } }, reason: null }),
    opening: async () => null, fractal: async () => null, record: async () => null, timing: async () => null,
    heat: async () => heat === "down" ? { data: null, reason: "the chain answered 502" } : { data: { expiry, totals: { callWall: 7500, putWall: 7400, gexSignAtSpot: heat }, chainAsOfMs: NOW }, reason: null },
    audit: async () => ({ data: null, reason: "x" }),
  };
}
const plan = async (...a: Parameters<typeof deps>) => buildGamePlan(await gatherInputs(a[0], NOW, deps(...a)));

test("one set, one side: on the map's own expiry the plan says the view's read, whatever a second count of it says", async () => {
  for (const [view, expiry] of [["daily", "2026-12-23"], ["weekly", "2026-12-24"]] as const) for (const zone of ["y+", "y-", "y?"]) for (const heat of [1, -1, null, "down"] as Heat[]) {
    const p = await plan(view, expiry, zone, { from: "map", expiry }, heat);
    assert.equal(p.dealer.sign, zone === "y+" ? 1 : zone === "y-" ? -1 : null, `${view} ${zone} against ${heat}`);
    assert.equal(p.dealer.atMs, NOW - 60_000, "the read time is the map's");
    if (zone !== "y?") assert.ok(gamePlanDetails(p).some((l) => /^Dealers (long|short) gamma on the Signals map of Dec 2[34], 2026/.test(l)));
  }
});

test("two sets: the plan names its one expiry and the strip names every expiry it adds up, so opposite sides do not contradict", async () => {
  const own: SideSet = { from: "own", days: 100, chain: "$SPX" };
  const p = await plan("quarterly", "2027-03-19", "y-", own, 1);
  assert.equal(gamePlanFace(p).dealer, "Mar 19, 2027 expiry, long gamma: moves tend slower");
  assert.ok(gamePlanDetails(p).some((l) => /^Dealers long gamma on Heatseeker's map of Mar 19, 2027/.test(l)));
  const strip = readModel({ spot: 7463.54, zeroGamma: 7464.43, callWall: null, putWall: null, gammaZone: "y-", set: sideSetWords(own) }).answer;
  assert.match(strip, /^Model read, every S&P 500 expiry to 100 days: dealer hedging adds to moves here; that changes above 7,464, /);
  assert.match(hedgingHere("y-", 7463.54, 7464.43, own), /^hedging adds to moves \(every S&P 500 expiry to 100 days\); that changes above/);
  // A Week plan priced to another date than the map's is another set: Heatseeker's side stands, under its own date.
  const w = await plan("weekly", "2026-12-31", "y+", { from: "map", expiry: "2026-12-24" }, -1);
  assert.equal(gamePlanFace(w).dealer, "Dec 31, 2026 expiry, short gamma: moves tend faster");
});

test("the set's words: the map's expiry, the view's own window and chain, nothing for a build that does not say", () => {
  assert.equal(sideSetWords({ from: "map", expiry: "2026-12-04" }), "Dec 4, 2026 expiry");
  assert.equal(sideSetWords({ from: "own", days: 7, chain: "SPY" }), "every SPY expiry to 7 days");
  assert.equal(sideSetWords(null), null);
  assert.equal(hedgingHere("y?", 7463, 7464, { from: "own", days: 7, chain: "SPY" }), "hedging side not read");
});

test("every hedging sentence on the Models panel is handed the set, and the server says it from the rule that picks the side", () => {
  const panel = readFileSync("client/src/components/ModelsPanel.tsx", "utf8"), models = readFileSync("server/models.ts", "utf8");
  assert.equal((panel.match(/hedgingHere\([^)]*horizon\.sideSet\)/g) ?? []).length, 4);
  assert.match(panel, /set: sideSetWords\(horizon\.sideSet\)/);
  assert.match(models, /auditOf\(scaledProfile, levels, shared\?\.turningPoint != null \? shared\.atSpot : null\)/);
  assert.match(models, /sideSet: ModelHorizon\["sideSet"\] = shared\?\.turningPoint != null\n/);
});

test("Signals: Today and This week each name the expiry they count", () => {
  const say = (o: object) => todayPlan({ symbol: "$SPX", spot: 7463.54, sessionState: "intraday", dataState: "ok", atSpot: "long", straddle: 36, low: 7427, high: 7500, above: 7475, below: 7460, flip: 7462, ...o } as any).headline;
  assert.match(say({}), /the option map of the nearest expiry has/);
  assert.match(say({ weekExpiryLabel: "Thu Dec 24" }), /^For the options that expire Thu Dec 24 alone/);
});
