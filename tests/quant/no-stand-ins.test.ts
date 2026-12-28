import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { sizeNeedsVix } from "../../server/masterAlphaFit";
import { approxDelta } from "../../server/odteApproxDelta";
import * as rules from "../../shared/modelLevelRules";
import { DERIVATIONS } from "../../shared/levelDerivation";
import { vixToAtmPct } from "../../shared/vol";

// A figure that was not read gives no answer and says so. None of these may fall back to a made-up number.
const src = (f: string) => readFileSync(f, "utf8");
/** One function out of a server module that cannot be imported here (it opens the database), run with the given names in scope. */
function pull(file: string, name: string, scope: Record<string, unknown>): any {
  const s = src(file), at = s.search(new RegExp(`^(export )?function ${name}\\(`, "m"));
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
  const f = pull("server/models.ts", "extractLevels", { ...rules, fmtK: String, maxPain: () => 7000, wallBucket: (_: unknown, own: unknown) => own });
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
  assert.match(rules.levelsNotRead({ vix: null, ceiling: true, floor: true })!, /not read, because the VIX/);
  assert.equal(rules.levelsNotRead({ vix: 18, ceiling: true, floor: true }), null);
  assert.match(src("server/models.ts"), /levelsNotRead: levelsNotRead\(\{ vix,/);
  assert.match(src("client/src/components/ModelsPanel.tsx"), /horizon\.levelsNotRead \? \[\.\.\.extra\.notes, horizon\.levelsNotRead\]/, "listed with the chart's other data notes");
  assert.ok(DERIVATIONS.every((d) => !/18 used when it is missing|of the price when either is missing/.test(d.rule)));
});

test("Models levels: stretch levels need a floor and a ceiling; 2% of the price does not stand in", () => {
  const noFloor = kinds(18, BUCKETS.filter((b) => b.strike > 7000));
  assert.deepEqual(noFloor.filter((l) => /^t[12](Up|Down)$/.test(l.kind)), []);
  assert.equal(kinds(18).filter((l) => /^t[12](Up|Down)$/.test(l.kind)).length, 4);
  assert.match(rules.levelsNotRead({ vix: 18, ceiling: true, floor: false })!, /^Stretch levels: not read, because there is no floor/);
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
  assert.match(src("server/exitBrain.ts"), /if \(dayUnit == null\) throw/);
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

test("the daily model post is not sent on a made-up expected move", () => {
  const s = src("server/discordBatcaveCard.ts");
  assert.doesNotMatch(s, /spot \* 0\.005/);
  assert.match(s, /!st \|\| !\(Number\(st\.oneDayEM\) > 0\)\) return \{ ok: false, preview: `not posted:/);
});
