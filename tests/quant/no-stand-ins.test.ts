import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { sizeNeedsVix } from "../../server/masterAlphaFit";
import { approxDelta } from "../../server/odteApproxDelta";
import * as rules from "../../shared/modelLevelRules";
import { DERIVATIONS } from "../../shared/levelDerivation";
import { vixToAtmPct } from "../../shared/vol";
import { flipDistanceEM } from "../../shared/gammaRegime";
import { horizonExpectedMove } from "../../shared/horizonExpectedMove";
import { gradedScenarioOdds, toPercentTriple } from "../../server/impliedScenario";
import { cdfGrid, optionEnvelopes } from "../../shared/modelFractal";
import { HAND_SET_WHY, oddsTriple, viewOdds } from "../../shared/viewOdds";
import { dropStandIns, moveNotReadWhy } from "../../shared/modelStandIns";
import { closeOdds } from "../../shared/scenarioRegions";
import { pathsAtPricedMove } from "../../shared/modelPathEnds";
import { buildGamePlan, gamePlanFace } from "../../shared/gamePlan";
import { gatherInputs, saveDuePlans, type GamePlanDeps } from "../../server/gamePlan";
import { memoryPlanStore } from "../../server/gamePlanStore";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { dailyCardHeader } from "../../server/dailyCardHeader";
import { postInSlot } from "../../server/cardSlot";
import { ownWallPick } from "../../server/sharedLevels";

// A figure that was not read gives no answer and says so. None of these may fall back to a made-up number.
const src = (f: string) => readFileSync(f, "utf8");
/** One function out of a server module that cannot be imported here (it opens the database), run with the given names in scope. */
function pull(file: string, name: string, scope: Record<string, unknown>): any {
  const s = src(file), at = s.search(new RegExp(`^(export )?(async )?function ${name}\\(`, "m"));
  assert.ok(at >= 0, `${name} in ${file}`);
  const text = s.slice(at, s.indexOf("\n}\n", at) + 3).replace(/^export /, "");
  return new Function(...Object.keys(scope), `${stripTypeScriptTypes(text, { mode: "transform" })}\nreturn ${name};`)(...Object.values(scope));
}

test("master alpha: no VIX, no size, with the reason", () => {
  for (const v of [null, undefined, NaN, 0, -1]) assert.match(sizeNeedsVix(v)!, /^VIX not read/);
  assert.equal(sizeNeedsVix(16), null);
  const m = src("server/masterAlpha.ts");
  assert.doesNotMatch(m, /vix \?\? \d/);
  assert.match(m, /const size = noVix \? null : sizePosition\(/);
  assert.match(m, /const wantsSize = !noVix && promoted/, "no contract is priced or counted");
  assert.match(m, /const sizingNote = noVix \? `no size: \$\{noVix\}`/, "the reason comes first, whatever else is missing");
});

test("master alpha: the gamma-theta trigger is null, not 0 points, when it cannot be worked out", () => {
  const gtbr = pull("server/masterAlpha.ts", "gtbrComponent", { vixToAtmPct, neutralComponent: () => ({}), W_GTBR: 0.1 });
  for (const [g, v] of [[500, null], [500, 0], [0, 16]] as const) assert.deepEqual([gtbr(7000, g, v, "daily").gtbrPoints, gtbr(7000, g, v, "daily").gtbrPct], [null, null]);
  assert.ok(gtbr(7000, 500, 16, "daily").gtbrPoints > 0);
});

const bucket = (strike: number, callGex: number, putGex: number) => ({ strike, callGex, putGex, netGex: callGex - putGex });
const BUCKETS = [bucket(6800, 1, 9), bucket(6900, 2, 8), bucket(6960, 1, 6), bucket(7050, 9, 1), bucket(7080, 1, 4), bucket(7200, 5, 6)];
const PROFILE = { zeroGammaSpot: 6990, zeroVannaSpot: 7010, zeroCharmSpot: 6850, ranges: { gex: { min: -1, max: 1 } }, curve: [6900, 6950, 7000, 7050].map((spot, i) => ({ spot, gex: i })) };
const kinds = (vix: number | null, buckets = BUCKETS) => {
  const f = pull("server/models.ts", "extractLevels", { ...rules, fmtK: String, maxPain: () => 7000, ownWallPick, wallBucket: (_: unknown, own: unknown) => own });
  return (f(buckets, PROFILE, 7000, [], "weekly", vix, true) as Array<{ kind: string; price: number }>);
};

test("Models levels: with no VIX, the levels searched for inside its range are left out and the view says why", () => {
  const need = ["extremeVac", "downsidePivot", "vannaFlip", "zommaBridge", "charmTarget", "negGammaEntry", "upperVomma", "lowerVomma"];
  const without = kinds(null).map((l) => l.kind), withVix = kinds(18).map((l) => l.kind);
  assert.deepEqual(without.filter((k) => need.includes(k)), []);
  assert.ok(withVix.filter((k) => need.includes(k)).length >= 4, withVix.join(", "));
  for (const k of ["callWall", "putWall", "zeroGamma", "t1Up"]) assert.ok(without.includes(k), `${k} needs no VIX`);
  assert.ok(kinds(null).every((l) => Number.isFinite(l.price)));
  assert.equal(rules.viewSigma(7000, null, "weekly"), null);
  assert.ok(rules.viewSigma(7000, 18, "weekly")! > 0);
  assert.match(rules.levelsNotRead({ vix: null, ceiling: true, floor: true, experimental: true })!, /^Not read, because the VIX.*: fast-move zone, second level below, faster above, volatility flip, shelf below, top level above, far levels\.$/);
  assert.equal(rules.levelsNotRead({ vix: 18, ceiling: true, floor: true, experimental: true }), null);
  // Only what this build would have shown: no dealer-map levels with ?experimental=0, no "below floor" without a floor.
  assert.match(rules.levelsNotRead({ vix: null, ceiling: true, floor: true, experimental: false })!, /: fast-move zone, second level below\.$/);
  assert.match(rules.levelsNotRead({ vix: null, ceiling: true, floor: false, experimental: false })!, /: fast-move zone\. Stretch/);
  assert.match(src("client/src/components/ModelsPanel.tsx"), /const notRead = horizon\.levelsNotRead && \([\s\S]{0,360}Some levels not read<\/summary>/, "said on the card's face, the names one tap away");
  assert.match(src("client/src/components/ModelsPanel.tsx"), /\{!phone && notRead\}[\s\S]*\{phone && notRead\}/, "under the plain read, or by the chart title on a phone");
  assert.match(src("server/models.ts"), /levelsNotRead: levelsNotRead\(\{ vix, experimental: input\.experimental \?\? false,/);
  assert.match(src("client/src/components/ModelsPanel.tsx"), /horizon\.levelsNotRead \? \[\.\.\.extra\.notes, horizon\.levelsNotRead\]/, "listed with the chart's other data notes");
  assert.ok(DERIVATIONS.every((d) => !/18 used when it is missing|of the price when either is missing/.test(d.rule)));
});

test("Models levels: stretch levels need a floor and a ceiling; 2% of the price does not stand in", () => {
  const noFloor = kinds(18, BUCKETS.filter((b) => b.strike > 7000));
  assert.deepEqual(noFloor.filter((l) => /^t[12](Up|Down)$/.test(l.kind)), []);
  assert.equal(kinds(18).filter((l) => /^t[12](Up|Down)$/.test(l.kind)).length, 4);
  assert.match(rules.levelsNotRead({ vix: 18, ceiling: true, floor: false, experimental: true })!, /^Stretch levels: not read, because there is no level below the price/);
});

test("0DTE alerts: no expected move, no delta, so no contract is picked on one", () => {
  for (const em of [0, NaN, -3]) assert.equal(approxDelta(7000, 7000, em, "call"), null);
  assert.equal(approxDelta(7000, 7000, 40, "call"), 0.5);
  const s = src("server/odteAlertEngine.ts");
  assert.match(s, /if \(delta == null \|\| delta < 0\.30/);
  assert.match(s, /if \(legacyDelta == null\) return gateReject\(/);
});

test("exit hazard: no session on file, no usual minute move and no assumed delta", () => {
  assert.equal(pull("server/hazardEngine.ts", "refUnit", { refUnitCache: null, loadDays: () => [] })(), null);
  assert.equal(pull("server/hazardEngine.ts", "refUnit", { refUnitCache: null, loadDays: () => [{ unit: 0.9 }] })(), 0.9);
  assert.match(src("server/exitBrain.ts"), /if \(dayUnit == null\) notRead\.push\("hazard: not read \(no whole session of minute bars is on file\)"\)/);
  const r = src("server/routes.ts"), h = r.slice(r.indexOf('app.post("/api/edge/hazard"'), r.indexOf('app.get("/api/edge/hazard/status"'));
  assert.doesNotMatch(h, /absDelta = 0\.5/);
  assert.match(h, /if \(!\(strike > 0 && spot > 0\)\) return res\.status\(400\)/);
  assert.match(h, /if \(dayUnitPts == null\) return res\.status\(422\)/);
});

test("intraday pivot zones: none without a 1-day expected move", () => {
  const f = pull("server/auditEnrich.ts", "computeIntradayPivot", { gammaZoneEffect: () => "unknown" });
  const base = { spot: 7000, vix: 16, levels: [], audit: { mainPivot: 6990 }, etMinutes: 600, closeMin: 960 };
  assert.equal(f({ ...base, dailyEM: 0 }), null);
  assert.equal(f({ ...base, dailyEM: NaN }), null);
  assert.ok(f({ ...base, dailyEM: 45 }).halfWidth > 0);
});

// ── From "VIX and option prices not read" to every place a move or its odds end up ───────────────────────────────

const PROFILE_AT = { ...PROFILE, current: { charm: 1e9, gex: 1e9, dex: 1e9, vex: 0 }, curve: [], zeroCharmSpots: [], charmSlope: 0, ranges: { charm: { min: -1e9, max: 1e9 }, gex: { min: -1, max: 1 } }, contractCount: 10, netCTrue: 5 };
/** The server's own audit builder, for one view, with only the reads given. */
const auditFor = (horizon: string, reads: Record<string, unknown> = {}) => pull("server/models.ts", "buildAudit", {
  profileGexRegime: () => "positive", dexSlopeSignAt: () => "flat", dexSlopeSignValue: () => 0, dexSlopeLegacyLabel: () => "", vixToAtmPct, fmtK: String, flipDistanceEM,
  horizonExpectedMove, gradedScenarioOdds, toPercentTriple, cdfGrid, moveNotReadWhy, HAND_SET_WHY,
})(PROFILE_AT, [], 7000, { change: null, windowMin: null }, { iv1d: null, iv1dPrev: null, charmPrev: null, lastRecal: null, horizon, ...reads });
const normal = (sd: number) => (k: number) => 1 / (1 + Math.exp(-1.7 * (k - 7000) / sd));
const STRADDLE = { oneSigmaMove: 40, straddleMid: 32, strike: 7000 };
const VIEWS = ["daily", "weekly", "monthly", "quarterly"] as const;

test("nothing read: no move, no targets, no odds and a reason for each, on every view", () => {
  for (const h of VIEWS) {
    const a = auditFor(h);
    assert.deepEqual([a.expectedMove, a.scenarioTargets, a.closeTargets, a.scenarioProb, a.scenarioProbSource, a.scenarioProbEvent, a.impliedCdfGrid, a.flipDistanceEM], Array(8).fill(null), h);
    // After the close, on a weekend or a holiday the chain is read and has no expiry dated today: the 0DTE view says that.
    assert.equal(a.moveNotRead, h === "daily" ? "the VIX was not read and there is no usable same-day straddle" : "the VIX was not read and this view's expiry gave no usable option prices");
    assert.equal(a.oddsNotRead, `the expected move was not read (${a.moveNotRead})`);
    assert.match(a.oddsNotRead, /^the expected move was not read/);
    assert.match(oddsTriple(viewOdds(a)), /^Odds not read: the expected move was not read/);
  }
});

test("one of the two read: the move works, and odds come only from option prices", () => {
  const vixOnly = auditFor("weekly", { vixForEM: 18 });
  assert.equal(vixOnly.expectedMove.source, "vix-scaled");
  assert.ok(vixOnly.scenarioTargets.bull > 7000 && vixOnly.moveNotRead === null);
  assert.equal(vixOnly.scenarioProb, null, "no hand-set split");
  assert.equal(vixOnly.closeTargets.bull.prob, null);
  assert.match(viewOdds(vixOnly).why!, /option prices gave no usable odds/);
  const day = auditFor("daily", { straddleEM: STRADDLE });
  assert.deepEqual([day.expectedMove.source, day.scenarioTargets.bull, day.scenarioTargets.oneDayEM], ["0dte-straddle", 7040, 40]);
  const wk = auditFor("weekly", { impliedCdf: normal(120), impliedAtmTotalVol: 120 / 7000, impliedDistribution: { expiry: "2026-12-31" } });
  assert.deepEqual([wk.expectedMove.source, wk.scenarioProbSource, wk.oddsNotRead, wk.scenarioTargets.oneDayEM], ["implied-atm", "risk-neutral-implied", null, null]);
  assert.ok(wk.scenarioProb.base > 50);
});

test("nothing read: no path, no range on the chart, and the chart, the header and the rail say so", () => {
  const a = auditFor("weekly");
  assert.deepEqual(optionEnvelopes({ weekly: { horizon: "weekly", spot: 7000, targetIso: "2026-12-31", audit: a } }, Date.parse("2026-12-28T16:00:00Z"))[ "ranges"], []);
  assert.match(src("server/models.ts"), /const paths = pathTargets \? generatePaths\([^\n]*\) : \[\];/);
  assert.equal(closeOdds("bull", viewOdds(a).probs, a.scenarioTargets).chip, "odds not read");
  const chart = src("client/src/components/models/ModelPathChart.tsx"), panel = src("client/src/components/ModelsPanel.tsx");
  assert.match(chart, /No paths drawn: the expected move was not read \(\$\{moveWhy\}\)\./);
  assert.match(panel, /moveWhy=\{a\.moveNotRead \?\? null\}/);
  assert.doesNotMatch(panel, /probs = a\.scenarioProb;|\?\? "hand-set-heuristic", *$/m);
  // With no path the event band still has its days (it read them from the longest path, and an empty list threw).
  assert.match(panel, /horizon\.paths\.length \? horizon\.paths\.reduce/);
  // Odds not read, move read: the path is drawn and carries none.
  assert.deepEqual(pathsAtPricedMove({ spot: 7000, targets: { bull: 7100, base: 7000, bear: 6900 }, labels: ["NOW", "FRI"], probs: null }).map((p) => p.probability), [null, null, null]);
});

test("nothing read: the boards and the Game plan name it, and no plan is saved until a move is read", async () => {
  const at = etWallToEpochMs("2026-12-13", 89);
  const deps = (audit: any): GamePlanDeps => ({
    models: async () => ({ data: { session: "live", horizons: { weekly: { spot: 7000, targetIso: "2026-12-18", levels: [{ kind: "zeroGamma", price: 6990 }, { kind: "callWall", price: 7100 }, { kind: "putWall", price: 6900 }], audit, vol: { vix: null } } } }, reason: null }),
    opening: async () => null, fractal: async () => null, record: async () => null,
    heat: async () => ({ data: null, reason: "x" }), audit: async () => ({ data: null, reason: "x" }), timing: async () => ({ show: false, face: null, detail: "" }),
  });
  const none = auditFor("weekly"), read = auditFor("weekly", { vixForEM: 18 });
  const plan = buildGamePlan(await gatherInputs("weekly", at, deps(none)));
  assert.equal(plan.pricedMove, null);
  assert.equal(plan.bands, null);
  assert.ok(plan.missing.some((m) => m.part === "priced move"));
  assert.equal(gamePlanFace(plan).move, "Priced move not read");
  const store = memoryPlanStore();
  assert.deepEqual(await saveDuePlans(at, store, deps(none)), []);
  assert.deepEqual(await saveDuePlans(at + 60_000, store, deps(read)), ["weekly:2026-12-14"], "the slot stayed open");
});

test("nothing read: no matrix row is logged to be graded, the exit score and the close levels say why", async () => {
  const snap = pull("server/mmPredictions.ts", "snapshotHorizon", { console: { log() {} } });
  const mm = { cells: [{ regime: "NEUTRAL", zone: "AT_0G" }], currentRegime: "NEUTRAL", currentZone: "AT_0G" };
  assert.equal(await snap({ mmMatrix: mm, audit: auditFor("daily") }, "daily"), null);
  assert.match(src("server/exitBrain.ts"), /close levels: expected move not read/);
  assert.match(src("server/exitBrain.ts"), /reasons\.push\(\.\.\.notRead\);/);
  const r = src("server/routes.ts"), rt = r.slice(r.indexOf('app.get("/api/realtime-targets"'));
  assert.ok(rt.indexOf("if (!daily.audit?.scenarioTargets) return res.status(503)") < rt.indexOf("computeRealtimeTargets({"));
  assert.match(src("server/auditEnrich.ts"), /wickZonesNotRead: wickZone \? null/);
});

test("the daily model post: not sent without a move; with a move and no odds it prints none and records nothing", async () => {
  const post = (daily: any) => pull("server/discordBatcaveCard.ts", "postBatcaveDailyCard", { viewOdds, fetchJSON: async (p: string) => (p.includes("models") ? { horizons: { daily } } : {}) })({ dryRun: true });
  const no = await post({ spot: 7000, audit: auditFor("daily") });
  assert.deepEqual([no.ok, no.notSent], [false, "the 1-day expected move was not read (the VIX was not read and there is no usable same-day straddle)"]);
  assert.equal((await post(null)).notSent, "the daily model was not built");
  const s = src("server/discordBatcaveCard.ts");
  assert.doesNotMatch(s, /spot \* 0\.005/);
  assert.match(s, /if \(sp\) recordPrediction\(\{/, "a graded forecast needs read odds");
  assert.match(s, /n\/r: odds not read, \$\{odds\.why\}/);
  const h = dailyCardHeader(auditFor("daily"), null, null);
  assert.deepEqual([h.scen, h.top, h.scenarioFieldName], [null, null, "Scenarios (odds not read)"]);
});

test("a card that was not sent gives its slot back inside 15 minutes; one that went out never repeats", async () => {
  const fired = new Set<string>(), said: string[] = [];
  let answers: any[] = [], posts = 0;
  const run = (minutesIn: number) => postInSlot({ fired, key: "2026-12-28", minutesIn, label: "daily card", post: async () => { posts++; return answers.shift(); }, save: () => {}, log: (l) => said.push(l) });
  const no = { ok: false, preview: "", notSent: "the 1-day expected move was not read" };
  answers = [no, no, { ok: true, preview: "" }];
  assert.deepEqual([await run(0), await run(1), await run(2), await run(3)], ["retry", "retry", "done", "skipped"]);
  assert.equal(posts, 3);
  assert.match(said[0], /not posted, the 1-day expected move was not read\. Trying again/);
  fired.clear(); answers = [no];
  assert.deepEqual([await run(15), await run(16)], ["gave up", "skipped"]);
  assert.match(said[said.length - 1], /window is over/);
  // Handed to Discord and refused there: not tried again, so it cannot post twice.
  fired.clear(); answers = [{ ok: false, preview: "x" }];
  assert.deepEqual([await run(0), await run(1)], ["done", "skipped"]);
  // Two ticks at once: the slot is held while the first is building.
  fired.clear(); answers = [no, no];
  assert.deepEqual(await Promise.all([run(0), run(0)]), ["retry", "skipped"]);
  const d = src("server/discordScheduler.ts");
  assert.equal(d.match(/await postInSlot\(\{/g)?.length, 2);
  assert.doesNotMatch(d, /await postBatcaveDailyCard\(\)/);
  // A daily card tried again at 9:31 is saved as the daily one, not by the clock.
  assert.match(d, /daily card", post: \(\) => postBatcaveDailyCard\(\{ slot: "daily" \}\)/);
  assert.match(d, /half-hour card", post: \(\) => postBatcaveDailyCard\(\{ slot: "halfhour" \}\)/);
  assert.match(src("server/discordBatcaveCard.ts"), /source: opts\?\.slot \?\? \(isDailySlot \? "daily" : "halfhour"\)/);
});

test("a build stored before this rule is cleared of its stand-ins before it is served", () => {
  const paths = [{ kind: "bull", probability: 0.2, probabilitySource: "hand-set-heuristic" }];
  const ends = { bull: { price: 7038.5, prob: 20 }, base: { price: 7000, prob: 55 }, bear: { price: 6961.5, prob: 25 } };
  const old = { horizon: "daily", vol: { vix: null }, paths, audit: { expectedMove: { source: "fixed-fallback", oneSigma: 38.5 }, scenarioTargets: { bull: 7038.5, base: 7000, bear: 6961.5, oneDayEM: 38.5 }, closeTargets: ends, scenarioProb: { bull: 20, base: 55, bear: 25 }, scenarioProbSource: "hand-set-heuristic" } } as any;
  const a = dropStandIns(old);
  assert.deepEqual([a.paths, a.audit.expectedMove, a.audit.scenarioTargets, a.audit.closeTargets, a.audit.scenarioProb], [[], null, null, null, null]);
  const b = dropStandIns({ ...old, vol: { vix: 18 }, audit: { ...old.audit, expectedMove: { source: "vix-scaled", oneSigma: 40 } } });
  assert.deepEqual([b.paths[0].probability, b.audit.scenarioProb, b.audit.closeTargets.bull.prob, b.audit.closeTargets.bull.price], [null, null, null, 7038.5]);
  const good = { ...old, audit: { ...old.audit, expectedMove: { source: "0dte-straddle", oneSigma: 40 }, scenarioProbSource: "risk-neutral-implied" } };
  assert.equal(dropStandIns(good), good, "nothing to clear: returned as it came");
  // A longer view with no VIX: an old build's 1-day figure may be the stand-in; a build made under this rule holds a real straddle's.
  const wk = { horizon: "weekly", vol: { vix: null }, paths: [], audit: { expectedMove: { source: "implied-atm", oneSigma: 90 }, scenarioTargets: { bull: 7090, base: 7000, bear: 6910, oneDayEM: 38.5 }, scenarioProb: null } } as any;
  assert.equal(dropStandIns(wk).audit.scenarioTargets.oneDayEM, null);
  const ruled = { ...wk, audit: { ...wk.audit, moveNotRead: null } };
  assert.equal(dropStandIns(ruled), ruled);
  assert.equal(a.audit.moveNotRead, moveNotReadWhy(true));
  assert.match(src("server/routes.ts"), /entry\.data\.horizons\[k\] = dropStandIns\(/);
});

test("no words are left for a move that was assumed", () => {
  for (const f of ["shared/modelChartWords.ts", "shared/gamePlan.ts", "shared/modelFractal.ts"])
    assert.doesNotMatch(src(f), /fixed-fallback|assumed (move|top|bottom)|fixed 1%|1% stand-in|fixed stand-in/, f);
});
