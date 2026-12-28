// The last small rows of the master list (December 28, 2026): S6, X5, R-X3, R5, E2 and X20. S7, S4 and V14 are in the
// files that already hold those cards (gamma-oi-only, one-set-of-levels, board-e-phone).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { BRIEF_ROLES, briefNames, inLine } from "../../shared/eodBriefWords";
import * as moc from "../../shared/mocBrief";
import { moveReadAt, timeLeftGate, triggerGate } from "../../shared/mocPlay";
import { strikeSpacingFor } from "../../server/schwabDataPolicy";
import { enhancerBrief, EOD_SYSTEM_PROMPT } from "../../server/eodEnhancer";
import { cardLevelName, chainAbove, chainBelow, playbookCopy } from "../../server/levelPlaybook";
import { CRYPTO_RULES } from "../../shared/cryptoRules";
import { CRYPTO_RECORD_METHOD, cryptoRecordFace } from "../../shared/cryptoRecordWords";
import { GREEK_PLAIN, HEDGING_MAP_WORDS, MAP_VIEWS, mapTapWords } from "../../shared/greekPlain";
import { buildAlphaMarket, shortStep, WEEK_RECORD } from "../../shared/alphaMarket";
import { levelsToSave } from "../../shared/modelsRecord";
import { wordCount } from "../../shared/aiContext";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const HOUSE = /\b(buy\w*|sell\w*|take\w*|will|target\w*|bias\w*)\b/i;

test("S6: no face prints vol/OI or UOA", () => {
  const walk = (d: string): string[] => readdirSync(new URL(`../../${d}`, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
  for (const f of [...walk("client/src"), ...walk("shared"), "server/flowAlertEngine.ts", "server/uoaScanner.ts", "server/signalRecord.ts", "server/discordUoaCard.ts", "server/discordFlowCard.ts"]) {
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1").replace(/console\.\w+\([\s\S]*?\);/g, "");
    assert.doesNotMatch(src, /[Vv]ol\/OI|\bUOA\b/, f);
  }
});

test("X5: the end-of-day brief names its levels as the boxes do", () => {
  assert.deepEqual([briefNames({ up: "Ceiling", down: "Put wall" }).up, briefNames({ up: "Ceiling", down: "Put wall" }).down], ["Ceiling", "Put wall"]);
  assert.deepEqual([briefNames().up, briefNames({ up: "<b>x</b>", down: 7 }).down], ["Call wall", "Put wall"], "anything that is not a table name is the count's");
  // The builder itself, taken out of the routes file and run.
  const src = read("server/routes.ts"), a = src.indexOf("  function buildDeterministicEodBrief(input: {"), b = src.indexOf("  let _lastMocGate: TimeLeftGate | null = null;");
  const js = stripTypeScriptTypes(src.slice(a, b), { mode: "transform" });
  const scope: Record<string, unknown> = { ...moc, moveReadAt, timeLeftGate, triggerGate, strikeSpacingFor, briefNames, BRIEF_ROLES, inLine };
  const build = new Function(...Object.keys(scope), `let _lastMocGate = null, _lastMocPlay = null;\n${js}\nreturn buildDeterministicEodBrief;`)(...Object.values(scope)) as (i: any) => string;
  const base = { spx: 7200, vix: 18, iv: 0.8, gex: 2, callWall: 7210, putWall: 7150, zeroGamma: 7190, hvl: 7205, gammaFlip: 7190, upside: 7240, downside: 7130, t2up: 7260, t2down: 7110, mopex: 7200, vanna: 7215, zomma: 7185, charm: 7225, negGamma: 7220, upperVomma: 7235, lowerVomma: 7165, pcRatio: 1, opex: false, pricedMove: { move: 60, why: null, readMs: null }, nowMs: etWallToEpochMs("2026-12-07", 14 * 60), names: { up: "Ceiling", down: "Floor" } };
  for (const q of [10, 45, 80]) for (const callWall of [7204, 7290]) for (const putWall of [7196, 7100]) {
    const t = build({ ...base, qscore: q, callWall, putWall });
    assert.doesNotMatch(t, /HVL|MOPEX|VOMMA|VANNA|ZOMMA|Zero Gamma|zero-|gamma.flip|\bT[12]\b|call wall|put wall|undefined|the the/i, `${q} ${callWall} ${putWall}`);
    assert.match(t, /\| Ceiling \|/); assert.match(t, /\| Floor \|/); assert.match(t, /\| Strongest pin \|/);
    assert.equal(t.match(/\| Turning point/g)?.length, 1, "one row: the second box holds the same level");
  }
  assert.match(build({ ...base, qscore: 80, gammaFlip: 7195 }), /\| Turning point \(breakout\) \|/, "a number typed into the second box has its own row");
  assert.doesNotMatch(EOD_SYSTEM_PROMPT, /HVL|Zero Gamma|Gamma Flip|Call Wall|Put Wall/);
  const sent = enhancerBrief({ ...base, qscore: 80, qBucket: "FRAGILE", notes: "" } as any);
  assert.match(sent, /^Ceiling: 7210$/m); assert.doesNotMatch(sent, /HVL|MOPEX|VOMMA|Zero Gamma/);
  // The saved play holds no level name, so the record is the same one.
  assert.doesNotMatch(read("server/mocPlayRecord.ts").split("CREATE TABLE")[1].split("`);")[0], /name|level/i);
  assert.match(read("client/src/components/TradeDesk.tsx"), /names: \{ up: boxSets\.up, down: boxSets\.down \}/);
});

test("X5: the Discord card, built whole, prints the site's names and no code words", async () => {
  const src = read("server/discordBatcaveCard.ts"), a = src.indexOf("function fmt0("), end = src.indexOf("\n}\n", src.indexOf("export async function postBatcaveDailyCard")) + 3;
  const js = stripTypeScriptTypes(src.slice(a, end), { mode: "transform" }).replace(/^export /gm, "");
  const lv = (kind: string, price: number) => ({ kind, price, side: price > 7200 ? "resistance" : "support", status: "held", name: kind });
  const levels = [lv("callWall", 7230), lv("putWall", 7160), lv("zeroGamma", 7185), lv("upsidePivot", 7240), lv("downsidePivot", 7150), lv("dominantMag", 7210), lv("strongMag", 7205), lv("upperVomma", 7260), lv("lowerVomma", 7130), lv("negGammaEntry", 7220), lv("zommaBridge", 7190), lv("t1Up", 7245), lv("t1Down", 7155), lv("mopexMaxPain", 7195), lv("charmTarget", 7215), lv("extremeVac", 7170)];
  const audit = { charmZeros: [7208, 7188], scenarioTargets: { bull: 7240, base: 7200, bear: 7160, oneDayEM: 40 } };
  const post = async (use: typeof levels, levelSource: unknown) => {
    const daily = { spot: 7200, audit, levels: use, levelSource, rangeBox: { low: 7160, high: 7230, status: "contained", anchorHigh: { kind: "callWall" }, anchorLow: { kind: "putWall" } } };
    const scope: Record<string, unknown> = { cardLevelName, chainAbove, chainBelow, playbookCopy, etTimeLabel: () => "10:00 AM ET", dexSlopeSignFromAudit: () => "positive", viewOdds: () => ({ probs: null, why: "not in this test" }), computeRealtimeTargets: async () => { throw new Error("none"); }, getTodayEventContext: () => ({}), isInternalRoute: () => true, internalJson: async (p: string) => (p.includes("models") ? { horizons: { daily } } : {}), recordPrediction() {}, BASE: "" };
    const r = await (new Function(...Object.keys(scope), `${js}\nreturn postBatcaveDailyCard;`)(...Object.values(scope)))({ dryRun: true });
    return String(r.preview);
  };
  let all = "";
  for (let i = 0; i < levels.length; i++) all += await post([...levels.slice(i), ...levels.slice(0, i)].filter((_, j) => j % 3 === 0 || j < 5), i % 2 ? { own: [], shared: ["ceiling", "floor"] } : { own: ["ceiling", "floor"] });
  assert.match(all, /CEILING 7230/); assert.match(all, /CALL WALL 7230/); assert.match(all, /TURNING POINT 7185/); assert.match(all, /SECOND LEVEL ABOVE/);
  assert.doesNotMatch(all, /\u03b3|vomma|zomma|charm|gamma flip|MAG\b|PIVOT  |undefined|\u2014, |is \u2014/i);
});

test("R-X3: the crypto card keeps its warning and losses on the face, in every state; the methods are behind Details", () => {
  const r = { graded: 12, hit5m: 1, doubled: 2, rugged: 6, dead: 3, noData: 1 }, face = (o: object) => cryptoRecordFace({ state: "ok", counts: { ...r, ...o } });
  const big = { graded: 60, rugged: 40, dead: 12, doubled: 5, hit5m: 3 };
  assert.equal(face({}), "Not for real money yet. 12 of 50 coins graded: 6 rug pulls, 3 dead, 2 doubled, 1 reached $5M.");
  assert.equal(face({ ...big, noData: 5 }), "Enough coins to count, not proof of profit. 60 coins graded: 40 rug pulls, 12 dead, 5 doubled, 3 reached $5M.");
  assert.equal(face({ ...big, noData: 30 }), "Not for real money yet. 60 coins graded: 40 rug pulls, 12 dead, 5 doubled, 3 reached $5M. Too many results missing: 33%, limit 20%.");
  // Edges: exactly the limit is allowed; just over it never prints as the limit; missing data shows before the count is full.
  assert.match(face({ ...big, noData: 15 }), /^Enough coins/); assert.match(face({ ...big, graded: 799, noData: 200 }), /missing: 20\.1%, limit 20%/);
  assert.match(face({ noData: 9 }), /^Not for real money yet\. 12 of 50 .* missing: 43%, limit 20%\.$/);
  assert.match(face({ ...big, noData: undefined }), /^Not for real money yet\..*Share of missing results not read\.$/);
  assert.equal(face({ graded: 0, hit5m: 0, doubled: 0, rugged: 0, dead: 0, noData: 0 }), "Not for real money yet. 0 of 50 coins graded.");
  // Waiting, failed, empty and old replies each have their own words.
  assert.deepEqual([cryptoRecordFace({ state: "loading" }), cryptoRecordFace({ state: "failed" }), cryptoRecordFace({ state: "ok", counts: null })], ["Not for real money. The record is still being read.", "Not for real money. Record not read: the request failed.", "Not for real money. Record not read: the reply held no count."]);
  assert.match(cryptoRecordFace({ state: "ok", counts: r, stale: true }), /1 reached \$5M\. Not current: the last refresh failed\.$/);
  for (const l of [face({}), face({ ...big, noData: 5 }), face({ ...big, noData: 30 }), ...CRYPTO_RECORD_METHOD]) assert.doesNotMatch(l, HOUSE, l);
  // The rule book's numbers, not typed ones.
  assert.ok(CRYPTO_RECORD_METHOD[0].includes(`until ${CRYPTO_RULES.grading.minSample} different coins have been graded with ${CRYPTO_RULES.grading.maxNoDataShare * 100}% or less`));
  assert.doesNotMatch(read("shared/cryptoRecordWords.ts").replace(/^\/\/.*$/gm, ""), /\b50\b|\b20%|\b0\.2\b/);
  const c = read("client/src/components/CryptoPanel.tsx");
  assert.ok(c.indexOf('data-testid="crypto-record-face"') > 0 && c.indexOf('data-testid="crypto-record-face"') < c.indexOf('<CardDetails id="crypto-brief"'), "on the face, above the Details");
  assert.match(c, /state: sigQ\.isError \? "failed" : "loading"/);
  const l = read("client/src/components/LevelRecordCard.tsx");
  assert.ok(l.indexOf('data-testid="level-record-method"') > l.indexOf("{open && ("), "the method line is inside the Details");
});

test("R5: the exposure map's buttons are plain, and each tap says what it is and the trade's word", () => {
  for (const g of GREEK_PLAIN) { assert.doesNotMatch(g.label, /GEX|vanna|charm|vomma|zomma/i); assert.match(mapTapWords("greek", g.key)!.title, new RegExp(g.code)); }
  for (const v of MAP_VIEWS) assert.ok(mapTapWords("view", v.key)!.text.length > 20);
  assert.equal(new Set([...GREEK_PLAIN, ...MAP_VIEWS].map((x) => x.label)).size, 8);
  for (const x of [...GREEK_PLAIN.map((g) => mapTapWords("greek", g.key)!), ...MAP_VIEWS.map((v) => mapTapWords("view", v.key)!)]) { assert.ok(wordCount(`${x.title} ${x.text}`) <= 32, x.title); assert.doesNotMatch(x.text, HOUSE); }
  assert.equal(mapTapWords("greek", "nope"), null);
  // The card's face at its fullest, as CI's worst state prints it, with these buttons: 40 words or fewer.
  assert.ok(wordCount(`Thermal · dealer exposure map ${[...MAP_VIEWS, ...GREEK_PLAIN].map((x) => x.label).join(" ")} stale read 2:49 PM ET 12 nearest expiries model OI held from Dec 27, 2026 partial: 12 unpriced 12-expiry set · 2:49 PM ET, Dec 28, 2026 calming above 7550 swing below 7300 turning point 7464 Details`) <= 40);
  assert.doesNotMatch(HEDGING_MAP_WORDS.join(" "), HOUSE);
  const t = read("client/src/components/ThermalHeatmap.tsx");
  assert.match(t, /tapWords\("view", m\)/); assert.match(t, /tapWords\("greek", g\.key\)/); assert.match(t, /data-testid="thermal-tap-words"/);
  assert.doesNotMatch(t, /greek\.toUpperCase\(\)|"2\.5D"/);
});

test("E2: Edge Lab's two sets come from the shared builder, each with its chip; the week's record is said where it is", () => {
  const ui = read("client/src/components/edgelab/IndexLevelSets.tsx");
  for (const k of ['queryKey: ["/api/odte/map", "$SPX"]', 'queryKey: ["/api/odte/map", "$SPX", "week"]', 'queryKey: ["/api/odte/level-record"]', "buildAlphaMarket({", 'testId="edge-levels-today-set-chip"', 'testId="edge-levels-week-set-chip"', "s.path.map("]) assert.ok(ui.includes(k), k);
  assert.match(read("client/src/components/edgelab/EdgeBriefing.tsx"), /<IndexLevelSets \/>/);
  const map = (o: any) => ({ ok: true as const, body: { symbol: "$SPX", spot: 7200, expiry: "2026-12-28", dataState: "ok", reason: null, chainAsOfMs: 1, session: { state: "intraday" }, band: { atSpot: "long" }, range: { straddle: 30, low: 7170, high: 7230 }, landmarks: { pin: 7200, wallAbove: 7250, magnetBelow: 7150, flip: 7180 }, ...o } as any });
  const none = { ok: false as const, why: "the request failed" };
  const m = buildAlphaMarket({ state: none, today: map({}), week: map({ expiry: "2026-12-31", band: { atSpot: "short" }, landmarks: { pin: null, wallAbove: 7300, magnetBelow: 7100, flip: 7220 } }), record: none });
  assert.deepEqual(m.sets.map((s) => s.step), ["Below 7,180: bigger swings in this model.", "Above 7,220: smaller swings in this model."]);
  assert.equal(shortStep("indeterminate", 7200, 7180), null); assert.equal(shortStep("long", 7200, null), null);
  // The face in every state: at most 40 words.
  const face = (s: (typeof m.sets)[number]) => [s.title, ...s.levels.flatMap((l) => [l.name, l.value]), s.step ?? "", s.state === "ok" ? "" : `Not read: ${s.note}`].join(" ");
  assert.ok(wordCount(["S&P 500 levels", ...m.sets.map(face)].join(" ")) <= 40);
  for (const s of buildAlphaMarket({ state: none, today: none, week: map({ sameAsNearest: true }), record: none }).sets) { assert.equal(s.step, null); assert.ok(s.note); }
  // A read that is not current says so on the tile, not only in the chip.
  const old = buildAlphaMarket({ state: none, today: map({ dataState: "stale", reason: "the last refresh failed" }), week: map({}), record: none }).sets[0];
  assert.deepEqual([old.state, old.note], ["ok", "not current: the last refresh failed"]);
  assert.match(ui, /\{set\.note && <p [^\n]*-not-current`\}/); assert.ok(ui.indexOf("-not-current`") < ui.indexOf("-note`"), "in the tile that has levels");
  // The Models store does save the week's levels, which the old sentence denied.
  assert.doesNotMatch(read("shared/alphaMarket.ts"), /not saved/); assert.match(WEEK_RECORD, /saved once for each week.*graded when the week has ended/); assert.doesNotMatch(WEEK_RECORD, HOUSE);
  const at = etWallToEpochMs("2026-12-28", 10 * 60);
  const saved = levelsToSave({ session: "live", horizons: { weekly: { spot: 7200, targetIso: "2026-12-31", chainAsOfMs: at, levels: [{ kind: "callWall", price: 7300 }] } } }, at);
  assert.deepEqual(saved.map((l) => [l.view, l.endDay, l.price]), [["weekly", "2026-12-31", 7300]]);
});

test("X20: the ceiling for controls under 24 px is what CI measured, one, not 29", () => {
  const t = JSON.parse(read("tests/ux/budget.json")).perViewport.tapTargetsUnder24;
  assert.deepEqual([t["tablet-landscape"], t["tablet-13-landscape"], t["tablet-portrait"], t["phone-se"], t["phone-15"], t.default], [1, 1, 0, 0, 0, 0]);
});
