// Where the three Models paths end (shared/modelPathEnds.ts; owner, 2026-12-07: "end at the priced move so the
// lines match the odds; far levels stay as marked levels").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PATH_END_RULE, PATH_END_RULE_VERSION, pathEndRule, pathEventText, pathsAtPricedMove, upgradeLegacyPaths, usableTargets, waypointDay,
} from "../../shared/modelPathEnds";
import { axisTickLabel, pointsOutsideMove } from "../../shared/modelChartLayout";

// Read live 2026-12-07: price 7,249.12, priced move 51 points. The old lines ended at 7,412 (112 past the move),
// 7,348 (49 past) and 7,175 (23 past) while the odds were for a close at or above 7,300 / at or below 7,198.
const SPOT = 7249.12;
const TARGETS = { bull: 7300.12, base: 7249.12, bear: 7198.12 };
const PROBS = { bull: 16, base: 68, bear: 16 };
const DAY = ["OPEN", "11:00 AM", "12:30 PM", "2:00 PM", "CLOSE"];

test("bull ends at the price plus one move, bear at the price minus one, base at the price: the prices the odds are for", () => {
  const paths = pathsAtPricedMove({ spot: SPOT, targets: TARGETS, labels: DAY, probs: PROBS });
  const by = Object.fromEntries(paths.map((p) => [p.kind, p]));
  assert.deepEqual(paths.map((p) => p.kind), ["base", "bull", "bear"]);
  assert.equal(by.bull.target, TARGETS.bull);
  assert.equal(by.base.target, SPOT);
  assert.equal(by.bear.target, TARGETS.bear);
  for (const p of paths) {
    assert.equal(p.waypoints.length, 5);
    assert.equal(p.waypoints[0].price, SPOT, "every path starts at the price");
    assert.equal(p.waypoints[4].price, p.target, "and ends at its target");
    assert.equal(pointsOutsideMove(p.target, SPOT, 51), 0, `${p.kind}: no path ends past the move`);
  }
  // A straight line between the two: nothing estimates the points in between.
  assert.ok(Math.abs(by.bull.waypoints[2].price - (SPOT + 25.5)) < 1e-9);
  assert.deepEqual(by.base.waypoints.map((w) => w.price), [SPOT, SPOT, SPOT, SPOT, SPOT]);
  assert.ok(by.bear.waypoints.every((w, i, a) => i === 0 || w.price < a[i - 1].price), "the bear path only falls");
  // One set of odds: the audit's whole percentages, and the close range each is for.
  assert.deepEqual(paths.map((p) => p.probability), [0.68, 0.16, 0.16]);
  assert.deepEqual(by.bull.region, { lo: TARGETS.bull, hi: null });
  assert.deepEqual(by.base.region, { lo: TARGETS.bear, hi: TARGETS.bull });
  assert.deepEqual(by.bear.region, { lo: null, hi: TARGETS.bear });
  for (const p of paths) assert.equal(p.name, p.kind.toUpperCase(), "no path is renamed");
});

test("the last time step still carries the end price, and both readers of it still strip it", () => {
  const week = ["MON 12/7", "TUE 12/8", "WED 12/9", "THU 12/10", "FRI 12/11"];
  const bull = pathsAtPricedMove({ spot: SPOT, targets: TARGETS, labels: week, probs: PROBS }).find((p) => p.kind === "bull")!;
  assert.deepEqual(bull.waypoints.map((w) => w.label), ["MON 12/7", "TUE 12/8", "WED 12/9", "THU 12/10", "FRI 12/11 7,300"]);
  // The time axis (shared/modelChartLayout.ts) and the weekly event band (ModelsPanel.tsx EventBand).
  assert.equal(axisTickLabel(bull.waypoints[4].label), "FRI 12/11");
  const band = (label: string) => { const m = label.match(/^([A-Z]{3}\s+\d{1,2}\/\d{1,2})/); return m ? m[1] : label; };
  assert.deepEqual(bull.waypoints.map((w) => band(w.label)), week);
  const panel = readFileSync(new URL("../../client/src/components/ModelsPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /const m = w\.label\.match\(\/\^\(\[A-Z\]\{3\}\\s\+\\d\{1,2\}\\\/\\d\{1,2\}\)\/\);/, "the event band parser is the one tested here");
  assert.equal(waypointDay("CLOSE 7,486"), "CLOSE");
  assert.equal(waypointDay("FRI 12/11 612.40"), "FRI 12/11");
  assert.equal(waypointDay("2:00 PM"), "2:00 PM");
  const spy = pathsAtPricedMove({ spot: 724.9, targets: { bull: 730.01, base: 724.9, bear: 719.79 }, labels: DAY, probs: PROBS });
  assert.equal(spy[1].waypoints[4].label, "CLOSE 730.01");
});

test("a build stored before the rule is redrawn on it from figures it already holds; a marked one is left alone", () => {
  const legacy = {
    spot: SPOT,
    paths: [
      { kind: "base" as const, name: "MAGNET", probability: 0.2, probabilitySource: "risk-neutral-implied", target: 7412, waypoints: DAY.map((d, i) => ({ label: i === 4 ? "CLOSE 7,412" : d, t: i / 4, price: SPOT + (i * 163) / 4 })), color: "base" },
      { kind: "bull" as const, name: "BULL", probability: 0.1, probabilitySource: "risk-neutral-implied", target: 7348, waypoints: [], color: "bull" },
      { kind: "bear" as const, name: "BEAR", probability: 0.7, probabilitySource: "risk-neutral-implied", target: 7175, waypoints: [], color: "bear" },
    ],
    audit: { scenarioProb: PROBS, scenarioProbSource: "risk-neutral-implied", scenarioTargets: { ...TARGETS, oneDayEM: 51, horizonEM: 51 }, closeTargets: { bull: { price: 7348, prob: 10 }, base: { price: 7412, prob: 20 }, bear: { price: 7175, prob: 70 } } },
    levels: [{ kind: "dominantMag", price: 7412 }],
  };
  const up = upgradeLegacyPaths(legacy);
  assert.deepEqual(up.pathEnds, { rule: "priced-move", version: 2 });
  assert.deepEqual(up.paths.map((p) => [p.kind, p.target, p.name]), [["base", SPOT, "BASE"], ["bull", TARGETS.bull, "BULL"], ["bear", TARGETS.bear, "BEAR"]]);
  assert.equal(up.paths[1].waypoints[4].label, "CLOSE 7,300");
  assert.deepEqual(up.paths.map((p) => p.probability), [0.68, 0.16, 0.16], "the paths carry the graded odds, not the old range odds");
  assert.equal(up.paths[0].probabilitySource, "risk-neutral-implied");
  assert.deepEqual(up.audit.closeTargets, { bull: { price: TARGETS.bull, prob: 16 }, base: { price: SPOT, prob: 68 }, bear: { price: TARGETS.bear, prob: 16 } });
  assert.deepEqual(up.levels, legacy.levels, "the far level is still a level");
  // A stored copy's touch figures were for the old ends and it holds no curve to redo them: none is shown.
  const withTouch = upgradeLegacyPaths({ ...legacy, paths: legacy.paths.map((p) => ({ ...p, pTouch: 0.4, pCloseBeyond: 0.2 })) });
  for (const p of withTouch.paths) assert.ok(!("pTouch" in p) && !("pCloseBeyond" in p), `${p.kind}: no stale touch figure`);
  assert.deepEqual(up.audit.scenarioTargets, legacy.audit.scenarioTargets, "what the record grades is untouched");
  assert.equal(legacy.paths[0].target, 7412, "the stored copy is not changed in place");
  assert.equal(upgradeLegacyPaths(up), up, "already on the rule: returned as it came");
  const noTargets = { ...legacy, audit: { scenarioProb: PROBS } };
  assert.equal(upgradeLegacyPaths(noTargets), noTargets, "nothing to redraw from: returned as it came");
  assert.equal(usableTargets({ bull: 7300, base: 7300, bear: 7198 }), false);
  assert.deepEqual(pathEndRule(), { rule: PATH_END_RULE, version: PATH_END_RULE_VERSION });
  assert.equal(pathEventText("bull", TARGETS), "close >= 7300.12 (the bull path's end: the price plus one expected move)");
  assert.match(pathEventText("base", TARGETS), /^close between 7198\.12 and 7300\.12 \(neither; the base path is drawn flat at the price, 7249\.12\)$/);
});

test("the server draws the paths to the audit's targets with the audit's odds, marks the build, and the record is untouched", () => {
  const m = readFileSync(new URL("../../server/models.ts", import.meta.url), "utf8");
  assert.match(m, /const audit = auditOf\(scaledProfile, levels,[^\n]*\n\s*const own = [^\n]*\n[\s\S]{0,200}const st = audit\.scenarioTargets;\s*[^\n]*\n\s*const pathTargets = st \? \{ bull: st\.bull, base: st\.base, bear: st\.bear \} : null;\s*const paths = pathTargets \? generatePaths\(displaySpot, pathTargets, audit\.scenarioProb, waypointLabels\) : \[\];/);
  assert.match(m, /return pathsAtPricedMove\(\{ spot, targets, labels: waypointDates, probs \}\)/);
  assert.doesNotMatch(m, /upsidePivot\?\.price \?\? callWall\?\.price \?\? spot \* 1\.01|dominantMag\?\.price \?\? zeroGamma\?\.price \?\? spot|maxDropPct/, "no path end is a level, a set distance or a cap");
  assert.match(m, /bull: \{ price: scenarioTargets\.bull, prob: scenarioProb\?\.bull \?\? null \},/, "the PATH ENDS row reads the same targets and odds");
  assert.match(m, /paths,\s*pathEnds: pathEndRule\(\),\s*audit,/);
  // What is graded: audit.scenarioTargets and audit.scenarioProb (server/calibration.ts). Neither moved.
  assert.match(m, /bull: r2\(spot \+ horizonEM\),\s*base: r2\(spot\),\s*bear: r2\(spot - horizonEM\),/);
  const cal = readFileSync(new URL("../../server/calibration.ts", import.meta.url), "utf8");
  assert.doesNotMatch(cal, /closeTargets|\.paths\b|waypoints/, "the calibration table never stored a path end");
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /if \(h\) entry\.data\.horizons\[k\] = upgradeLegacyPaths\(h as any\) as any;/, "a stored build is redrawn before it is served");
});
