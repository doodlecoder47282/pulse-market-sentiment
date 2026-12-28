// The rule labels on levels (review item R-M10): shared/levelActionRules.ts, server/levelActions.ts and
// client/src/components/models/LevelActionLabels.tsx. Hand-worked cases for long gamma, short gamma, the price at the
// turning point, the price past a level and missing data; the edition; every shared text; and the counts, on settled bars
// after the save only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { wordCount } from "../../shared/aiContext";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { bannedWordIn, buildGamePlan, gamePlanAi, gamePlanStrings, type GamePlan, type GamePlanInputs } from "../../shared/gamePlan";
import { BANNED_WORDS_RE } from "../../shared/gamePlanRules";
import { fixtureInputs } from "../../shared/gamePlanFixture";
import { composeOdteMap, renderOdteMapText, type ForwardLike } from "../../shared/odteMap";
import {
  ACTION_FACE_WORDS, ACTION_LABEL, ACTION_NOTE, ACTION_RECORD_GATE, actionDetail, actionFaceText, actionRecordText, buildLevelActions, gradeAction,
  LEVEL_ACTION_RULES_VERSION, WEEK_SIDE_RULE, ownCountLevels, type LevelActions, type LevelActionsReply,
} from "../../shared/levelActionRules";
import { actionCounts, gradeDueActions, levelActionsAllowed, levelActionsFor, levelActionTick, saveDueActions, sqliteActionStore, type LevelActionDeps } from "../../server/levelActions";
import { levelsFromWords, type GradeDeps } from "../../server/gamePlan";

const ROOT = new URL("../../", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
const at = (day: string, h: number, m = 0) => etWallToEpochMs(day, h * 60 + m);
const MON = "2026-12-14", NOW = at(MON, 10, 30);
async function db(): Promise<any> {
  try { const D = createRequire(import.meta.url)("better-sqlite3"); return new D(":memory:"); }
  catch { const { DatabaseSync } = await import("node:sqlite" as string); return new DatabaseSync(":memory:"); }
}

// ── Hand-worked inputs ──────────────────────────────────────────────────────

/**
 * Price 7,000, straddle 40. Largest positive strike below: 6,980 (the next one 6,950); above: 7,030; the turning point
 * 6,930. By hand: floor zone 6,980 to 6,980 + 0.06% of 7,000 = 6,984.2, failing one point under the next strike, 6,949;
 * ceiling zone from 7,030 to the straddle top 7,040, failing 0.3% over it, 7,061.12.
 */
function fwd(over: Partial<ForwardLike> = {}): ForwardLike {
  const s = (strike: number, gex: number) => ({ strike, gex, callOI: 1000, putOI: 1000 });
  return {
    symbol: "$SPX", asOf: new Date(NOW).toISOString(), chainAsOfMs: NOW, spot: 7000, expiry: MON, dte: 0, gexValid: true, regime: "long_gamma", netGex: 5e9,
    levels: { callWall: 7030, putWall: 6980, gammaFlip: 6930, pin: 6980 }, expectedMove: { sigma: 50, straddle: 40 },
    session: { state: "intraday", minutesToClose: 330, projMinutes: 330 }, bars: { priorClose: 6990, sessionHigh: 7005, sessionLow: 6990, orbHigh: null, orbLow: null, vwap: null },
    strikes: [s(6950, 1e9), s(6980, 3e9), s(7030, 2e9)], gammaCrossings: [6930], weighting: { kind: "oi" } as any, ...over,
  };
}
const mapOf = (over: Partial<ForwardLike> = {}) => composeOdteMap(fwd(over), { edition: "personal" });
const planOf = (view: GamePlanInputs["view"], edit: (i: GamePlanInputs) => void = () => {}) => { const i = fixtureInputs(view, NOW); edit(i); return buildGamePlan(i); };
const today = (over: Partial<ForwardLike> = {}, plan = planOf("daily")) => buildLevelActions({ symbol: "$SPX", view: "daily", plan, map: mapOf(over), nowMs: NOW })!;
/** The Week at 7,066 with the turning point 7,023, the ceiling 7,195 and the floor given. */
const weekPlan = (sign: 1 | -1 | null, floor = 7045, edit: (i: GamePlanInputs) => void = () => {}) => planOf("weekly", (i) => {
  // The side is the Signals map's (rules version 3); Heatseeker's own count says the opposite here, so a label that read it would show.
  i.heat.sign = sign === 1 ? -1 : 1; i.model!.side = { sign, expiry: i.heat.expiry!, readAtMs: NOW - 60_000 }; i.model!.levels.find((l) => l.kind === "putWall")!.price = floor; edit(i);
});
const week = (plan: GamePlan) => buildLevelActions({ symbol: "$SPX", view: "weekly", plan, nowMs: NOW })!;
const by = (a: LevelActions, role: string) => a.rows.find((r) => r.role === role);
const kinds = (a: LevelActions) => Object.fromEntries(a.rows.map((r) => [r.role, r.kind]));

// ── The rules ───────────────────────────────────────────────────────────────

test("Today, long gamma: the 0DTE map's zones carry the labels, each with its fail level, by hand", () => {
  const a = today();
  assert.equal(a.state, "ok");
  assert.deepEqual(kinds(a), { ceiling: "sell", floor: "buy", hold: "watch" });
  const f = by(a, "floor")!, c = by(a, "ceiling")!, h = by(a, "hold")!;
  assert.deepEqual([f.low, f.high, f.fails, f.label], [6980, 6984.2, { side: "under", price: 6949 }, "rule: buy zone"]);
  assert.deepEqual([c.low, c.high, c.fails, c.label], [7030, 7040, { side: "over", price: 7061.12 }, "rule: sell zone"]);
  assert.deepEqual([h.low, h.fails, h.label], [6930, { side: "through", price: 6930 }, "rule: watch"]);
  assert.deepEqual(f.grade, { from: "above", near: 6984.2, beyond: 6949 });
  assert.deepEqual(c.grade, { from: "below", near: 7030, beyond: 7061.12 });
  // The zones are the map's own, not worked out again.
  const z = mapOf().zones!;
  assert.deepEqual(z.map((x) => [x.kind, x.low, x.high]), [["dip", f.low, f.high], ["fade", c.low, c.high]]);
});

test("Today, a short-gamma pocket near the price is a watch label beside the zones", () => {
  const s = fwd().strikes;
  const a = today({ strikes: [...s, { strike: 7010, gex: -1e9, callOI: 1, putOI: 1 }] });
  assert.equal(by(a, "pocket")!.kind, "watch");
  assert.ok(by(a, "pocket")!.low < 7010 && by(a, "pocket")!.high > 7010);
});

const strike = (k: number, gex: number) => ({ strike: k, gex, callOI: 1, putOI: 1 });
test("a zone built on or over a short-gamma strike is never a buy or sell zone", () => {
  // Price 7,000, long gamma, straddle 40, 7,030 negative: the map's upper zone is 7,030 to 7,040, built on that strike.
  const low = [strike(6950, 1e9), strike(6980, 3e9)];
  for (const strikes of [[...low, strike(7030, -1e9)], [...low, strike(7030, -1e9), strike(7060, 2e9)], [...low, strike(7030, -1e8), strike(7060, 2e9)]]) {
    const a = today({ strikes });
    const c = by(a, "ceiling")!;
    assert.deepEqual([c.low, c.high, c.kind], [7030, 7040, "watch"]);
    assert.match(c.rule, /short-gamma strike/);
    assert.ok(a.rows.every((r) => r.kind !== "sell"));
    assert.equal(by(a, "floor")!.kind, "buy", "the other side keeps its own rule");
  }
  // A small short-gamma strike above, with a larger positive wall behind it.
  assert.equal(by(today({ strikes: [...low, strike(7060, 2e9), strike(7050, -1e8)] }), "ceiling")!.kind, "watch");
  // The buy side: a pocket too small for the map to name, inside the floor zone 6,980 to 6,984.2.
  const b = today({ strikes: [...low, strike(6983, -2e8), strike(7030, 2e9)] });
  assert.equal(by(b, "pocket"), undefined);
  assert.deepEqual([by(b, "floor")!.kind, by(b, "ceiling")!.kind], ["watch", "sell"]);
  // A pocket big enough to be named drops the map's floor zone altogether.
  assert.equal(by(today({ strikes: [...low, strike(6983, -2e9), strike(7030, 2e9)] }), "floor"), undefined);
});

test("Today's fail level stops at the nearest sign change, both sides", () => {
  const turnAt = (gammaFlip: number, gammaCrossings: number[] = [gammaFlip]) => today({ levels: { ...fwd().levels, gammaFlip }, gammaCrossings });
  // 6,965 is above the map's 6,949; 7,050 is under 7,061.12.
  const f = by(turnAt(6965), "floor")!;
  assert.deepEqual([f.kind, f.fails, f.grade!.beyond], ["buy", { side: "under", price: 6965 }, 6965]);
  const c = by(turnAt(7050), "ceiling")!;
  assert.deepEqual([c.kind, c.fails, c.grade!.beyond], ["sell", { side: "over", price: 7050 }, 7050]);
  // The nearest crossing counts, not only the named turning point.
  assert.equal(by(turnAt(6930, [6930, 7050]), "ceiling")!.fails!.price, 7050);
  assert.equal(by(turnAt(6930, [6930, 6965]), "floor")!.fails!.price, 6965);
  // A sign change inside a zone, or before it.
  for (const x of [7035, 7020]) assert.equal(by(turnAt(6930, [6930, x]), "ceiling")!.kind, "watch", String(x));
  assert.equal(by(turnAt(6982), "floor")!.kind, "watch");
  // A crossing 5 points away on either side: the price is at the turning point.
  for (const x of [6995, 7005]) {
    const a = turnAt(6930, [6930, x]);
    assert.ok(a.rows.every((r) => r.kind === "watch"), `${x}: ${JSON.stringify(kinds(a))}`);
    assert.match(by(a, "ceiling")!.rule, /at the turning point/);
    assert.deepEqual(by(a, "ceiling")!.fails, { side: "through", price: x });
  }
});

test("short gamma at the price: watch labels only, Today and the Week", () => {
  const t = today({ regime: "short_gamma", levels: { ...fwd().levels, gammaFlip: 7050 }, gammaCrossings: [7050] });
  assert.ok(t.rows.length >= 3);
  assert.ok(t.rows.every((r) => r.kind === "watch"), JSON.stringify(kinds(t)));
  assert.deepEqual(by(t, "floor")!.fails, { side: "over", price: 7050 });
  const w = week(weekPlan(-1));
  assert.deepEqual(kinds(w), { ceiling: "watch", floor: "watch", hold: "watch" });
  assert.match(by(w, "floor")!.rule, /short gamma/);
});

test("the Week, long gamma above the hold line: floor, ceiling and hold line, by hand", () => {
  const w = week(weekPlan(1));
  assert.deepEqual(kinds(w), { ceiling: "sell", floor: "buy", hold: "watch" });
  // 7,045 x 0.997 = 7,023.87, just above the turning point 7,023: the nearer of the two is the limit.
  assert.deepEqual(by(w, "floor")!.fails, { side: "under", price: 7023.87 });
  // 7,195 x 1.003 = 7,216.585.
  assert.equal(by(w, "ceiling")!.fails!.side, "over");
  assert.ok(Math.abs(by(w, "ceiling")!.fails!.price - 7216.585) < 0.006);
  // 7,040 x 0.997 = 7,018.88 is under the turning point, so the turning point is the limit.
  assert.deepEqual(by(week(weekPlan(1, 7040)), "floor")!.fails, { side: "under", price: 7023 });
});

test("a floor under the turning point is a watch label: dealer gamma changes sign before the price gets there", () => {
  const w = week(weekPlan(1, 6883));
  assert.deepEqual(kinds(w), { ceiling: "sell", floor: "watch", hold: "watch" });
  assert.match(by(w, "floor")!.rule, /turning point comes first/);
  // Today the same way: gamma turns short at 6,990, above the floor zone.
  assert.equal(by(today({ levels: { ...fwd().levels, gammaFlip: 6988 }, gammaCrossings: [6988] }), "floor")!.kind, "watch");
});

test("the price at the turning point (10 points or nearer), or under it: watch only", () => {
  for (const spot of [7033, 7023, 7013]) {
    const w = week(weekPlan(1, 6990, (i) => { i.model!.spot = spot; }));
    assert.deepEqual(kinds(w), { ceiling: "watch", floor: "watch", hold: "watch" }, String(spot));
    assert.equal(by(w, "hold")!.grade, null, "already at it: not counted");
  }
  assert.equal(by(week(weekPlan(1, 7030, (i) => { i.model!.spot = 7033.5; })), "ceiling")!.kind, "sell", "10.5 points away");
  const under = week(weekPlan(1, 6900, (i) => { i.model!.spot = 6980; }));
  assert.ok(under.rows.every((r) => r.kind === "watch"));
  assert.match(by(under, "floor")!.rule, /under the turning point/);
  assert.ok(today({ levels: { ...fwd().levels, gammaFlip: 6993 }, gammaCrossings: [6993] }).rows.every((r) => r.kind === "watch"));
});

test("the price past a level: its zone label is gone and it is not counted from there", () => {
  const under = week(weekPlan(1, 7080));
  assert.equal(by(under, "floor")!.kind, "watch");
  assert.match(by(under, "floor")!.rule, /already past/);
  const over = week(weekPlan(1, 7045, (i) => { i.model!.levels.find((l) => l.kind === "callWall")!.price = 7050; }));
  assert.equal(by(over, "ceiling")!.kind, "watch");
  // A map whose price has since moved under its floor zone.
  const m = { ...mapOf(), spot: 6970 };
  const t = buildLevelActions({ symbol: "$SPX", view: "daily", plan: planOf("daily"), map: m, nowMs: NOW })!;
  assert.equal(by(t, "floor")!.kind, "watch");
});

test("missing data: no labels, and the reason", () => {
  const why = (a: LevelActions) => { assert.equal(a.state, "none"); assert.equal(a.rows.length, 0); return a.reason; };
  assert.equal(why(week(weekPlan(null))), "dealer sign not read");
  assert.equal(why(today({ regime: "indeterminate" })), "dealer sign not read");
  assert.equal(why(week(weekPlan(1, 7045, (i) => { i.model = null; }))), "levels not read");
  assert.equal(why(week(weekPlan(1, 7045, (i) => { i.model!.stale = true; }))), "the option chain is old");
  assert.equal(why(week(weekPlan(1, 7045, (i) => { i.model!.levels = i.model!.levels.filter((l) => l.kind !== "zeroGamma"); }))), "turning point not read", "a pivot is not a turning point");
  assert.equal(why(week(weekPlan(1, 7045, (i) => { i.heat.expiry = "2026-12-31"; }))), "dealer sign is for another week's expiry");
  assert.equal(why(today({ gexValid: false })), "0DTE map not priced");
  assert.equal(why(today({ chainStale: true })), "the option chain is old");
  assert.equal(why(today({ session: { state: "closed", minutesToClose: 0, projMinutes: 0 } })), "the session is closed");
  assert.equal(why(today({ expiry: "2026-12-15" })), "the 0DTE map is another session's");
  assert.equal(why(buildLevelActions({ symbol: "$SPX", view: "daily", plan: planOf("daily"), map: null, nowMs: NOW })!), "0DTE map not read");
  assert.equal(why(buildLevelActions({ symbol: "$SPX", view: "daily", plan: planOf("daily"), map: composeOdteMap(fwd(), { edition: "investor" }), nowMs: NOW })!), "0DTE zones not read");
  assert.equal(why(buildLevelActions({ symbol: "$SPX", view: "weekly", plan: null, nowMs: NOW })!), "levels not read");
  // One level missing leaves the others.
  assert.deepEqual(kinds(week(weekPlan(1, 7045, (i) => { i.model!.levels = i.model!.levels.filter((l) => l.kind !== "callWall"); }))), { floor: "buy", hold: "watch" });
});

test("no labels on Month, 3 Months, another symbol, or the model's own count", () => {
  for (const view of ["monthly", "quarterly"] as const) assert.equal(buildLevelActions({ symbol: "$SPX", view, plan: planOf(view), nowMs: NOW }), null);
  assert.equal(buildLevelActions({ symbol: "SPY", view: "weekly", plan: weekPlan(1), nowMs: NOW }), null);
  // Read from the server's own source line, so a change of its words shows here.
  const line = (own: string[], shared = ["ceiling"]) => levelsFromWords({ view: "week", shared, own }, null);
  assert.deepEqual([...ownCountLevels(line([]))], []);
  assert.deepEqual([...ownCountLevels(line(["floor", "turning point"]))], ["floor", "turning point"]);
  assert.equal(ownCountLevels(line([], [])).size, 3);
  assert.equal(ownCountLevels(null).size, 3, "an unknown source is not trusted");
  assert.equal(ownCountLevels(levelsFromWords(null, "Opening read, 9:35 AM ET")).size, 0);
  const from = (s: string) => week(weekPlan(1, 7045, (i) => { i.model!.levelsFrom = s; }));
  assert.equal(from(line([], [])).reason, "floor and ceiling are the model's own count");
  assert.deepEqual(kinds(from(line(["floor"]))), { ceiling: "sell", hold: "watch" });
  assert.equal(from(line(["turning point"])).reason, "turning point not read");
  assert.equal(today({}, planOf("daily", (i) => { i.model!.levelsFrom = line([], []); })).state, "none");
});

// ── Words ───────────────────────────────────────────────────────────────────

const CASES: Array<[string, LevelActions]> = [
  ["today-long", today()],
  ["today-pocket", today({ strikes: [strike(6950, 1e9), strike(6980, 3e9), strike(7030, -1e9), strike(7060, 2e9)] })],
  ["today-short", today({ regime: "short_gamma", levels: { ...fwd().levels, gammaFlip: 7050 }, gammaCrossings: [7050], strikes: [...fwd().strikes, { strike: 7010, gex: -1e9, callOI: 1, putOI: 1 }] })],
  ["week-long", week(weekPlan(1))],
  ["week-short", week(weekPlan(-1, 6883))],
  ["week-none", week(weekPlan(null))],
];

test("the face is at most 40 words in every state, and every other word keeps the house rules", () => {
  const all = [...CASES.map((x) => x[1]), week(weekPlan(1, 7045, (i) => { i.heat.expiry = "2026-12-31"; })), { ...week(weekPlan(1)), readAtMs: at("2026-12-11", 16, 15) }];
  for (const a of all) {
    const face = actionFaceText(a);
    assert.ok(wordCount(face) <= ACTION_FACE_WORDS, `${wordCount(face)}: ${face}`);
    const strings = [face, ACTION_NOTE, ...a.rows.flatMap((r) => actionDetail(r, a.view))].map((s) => s.replaceAll(ACTION_LABEL.buy, "").replaceAll(ACTION_LABEL.sell, ""));
    assert.equal(bannedWordIn(strings), null);
    for (const r of a.rows) assert.match(r.label, /^rule: (buy zone|sell zone|watch)$/);
    for (const r of a.rows) assert.ok(r.fails, `${r.ruleId} names where it ends`);
  }
});

test("the record: no record yet, counts with no rate under the gate, a rate with its n at the gate", () => {
  const c = { saved: 0, settled: 0, reached: 0, held: 0, notCounted: 0, waiting: 0 };
  assert.equal(actionRecordText(null, "daily"), "No record yet.");
  assert.equal(actionRecordText({ ...c, saved: 1, waiting: 1 }, "weekly"), "No record yet (1 week saved and waiting to settle).");
  const under = actionRecordText({ ...c, saved: 80, settled: 80, reached: ACTION_RECORD_GATE - 1, held: 30 }, "daily");
  assert.match(under, /80 sessions settled, reached 49 times, held 30/);
  assert.doesNotMatch(under, /%/);
  const on = actionRecordText({ ...c, saved: 80, settled: 80, reached: 50, held: 31 }, "daily");
  assert.match(on, /held 31 \(62%, n=50\)/);
});

// ── The edition and every shared text ───────────────────────────────────────

const LABEL_WORDS = /rule: (buy|sell|watch)|buy zone|sell zone/i;
const memory = async () => sqliteActionStore(await db());
const deps = async (plan: GamePlan, over: Partial<LevelActionDeps> = {}): Promise<LevelActionDeps> => {
  const store = await memory();
  return { plan: async () => plan, map: async () => ({ map: mapOf(), reason: null }), store: async () => store, bars: async () => { throw new Error("no bars in this test"); }, related: async () => ({}), ...over };
};

test("server: labels in the personal edition only; investor, demo and an unknown value get null and read nothing", async () => {
  const plan = weekPlan(1);
  let touched = 0;
  const d = await deps(plan, { map: async () => { touched++; return { map: mapOf(), reason: null }; }, store: async () => { touched++; return memory(); }, plan: async () => { touched++; return plan; } });
  for (const e of ["investor", "demo", " Investor ", "DEMO", "investr", "public"]) {
    const env = { BATCAVE_EDITION: e };
    assert.equal(levelActionsAllowed(env), false, e);
    for (const [v, p] of [["daily", planOf("daily")], ["weekly", plan]] as const) assert.equal(await levelActionsFor(v, p, NOW, d, env), null, `${e} ${v}`);
    await levelActionTick(at(MON, 9, 36), d, env);
  }
  assert.equal(touched, 0, "nothing read, nothing stored");
  // Unset is the personal edition today (shared/edition.ts), so the labels show.
  for (const env of [{}, { BATCAVE_EDITION: "" }, { BATCAVE_EDITION: "personal" }]) assert.equal(levelActionsAllowed(env), true);
  const got = await levelActionsFor("weekly", plan, NOW, d, {});
  assert.deepEqual(got!.rows.map((r) => r.record), ["No record yet.", "No record yet.", "No record yet."]);
  const t = await levelActionsFor("daily", planOf("daily"), NOW, d, {});
  assert.equal(t!.rows.length, 3);
  for (const v of ["monthly", "quarterly"] as const) assert.equal(await levelActionsFor(v, planOf(v), NOW, d, {}), null);
  // A failed map read is a reason, never a broken plan.
  assert.equal((await levelActionsFor("daily", planOf("daily"), NOW, { ...d, map: async () => { throw new Error("502"); } }, {}))!.reason, "0DTE map not read");
});

test("server: the route attaches the labels beside the plan and nowhere else", () => {
  const r = src("server/routes.ts");
  assert.match(r, /res\.json\(\{ \.\.\.plan, actions: await levelActionsFor\(view, plan\) \}\)/);
  assert.match(r, /return res\.json\(\{ \.\.\.fx, actions: null, fixture:/, "the demo's fixed examples");
  // Only these files may know the labels: not the boards, the share pictures, the Discord card or any copy text.
  const files: string[] = [];
  const walk = (d: string) => { for (const n of readdirSync(join(ROOT, d))) { const p = `${d}/${n}`; if (statSync(join(ROOT, p)).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(n)) files.push(p); } };
  ["client/src", "server", "shared"].forEach(walk);
  const know = files.filter((f) => /levelActionRules|LevelActionLabels|levelActionsFor|levelActionTick|["'.]\.?\/levelActions["']/.test(src(f))).sort();
  assert.deepEqual(know, ["client/src/components/models/GamePlanCard.tsx", "client/src/components/models/LevelActionLabels.tsx", "server/gamePlan.ts", "server/levelActions.ts", "server/routes.ts", "shared/levelActionRules.ts"]);
  const say = files.filter((f) => /rule: (buy|sell) zone/.test(src(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")));
  assert.deepEqual(say, ["shared/levelActionRules.ts"]);
});

test("Copy for AI, the Details, the board strings and the 0DTE map's copied text never hold a label, even with labels attached", async () => {
  for (const view of ["daily", "weekly"] as const) {
    const plan = view === "weekly" ? weekPlan(1) : planOf("daily");
    const reply = { ...plan, actions: await levelActionsFor(view, plan, NOW, await deps(plan), {}) };
    assert.match(JSON.stringify(reply.actions), LABEL_WORDS, "the labels are there to leak");
    const strings = [...gamePlanStrings(reply), JSON.stringify(gamePlanAi(reply))];
    assert.equal(strings.find((s) => LABEL_WORDS.test(s)), undefined);
    assert.equal(bannedWordIn(strings), null);
  }
  assert.doesNotMatch(renderOdteMapText(mapOf()), LABEL_WORDS);
  assert.ok(BANNED_WORDS_RE.test(ACTION_LABEL.buy), "the words are still banned everywhere else");
});

test("client: the labels are left out of the picture and its text fallback, never registered for Copy for AI, and drawn only from the server's reply", () => {
  const c = src("client/src/components/models/LevelActionLabels.tsx");
  assert.match(c, /<section [^>]*data-bc-image-skip=""/);
  assert.match(c, /if \(!actions\) return null;/);
  assert.doesNotMatch(c, /useAiCard|CardDetails|clipboard|LevelActionsAllowed/);
  assert.match(c, /min-h-\[52px\]/, "a 44 px tap or more");
  const img = src("client/src/lib/cardImage.ts");
  assert.match(img, /hasAttribute\("data-bc-image-skip"\)\) return null/);
  assert.match(img, /const nodeText = t\.nodes\.map\(pictureText\)/);
  assert.match(img, /querySelectorAll<HTMLElement>\("\[data-bc-image-skip\]"\)/);
});

// ── The counts ──────────────────────────────────────────────────────────────

const bar = (low: number, high: number, close: number) => ({ low, high, close });
test("counting one label: reached at the near edge, held unless a close from then on is past the limit", () => {
  const g = { from: "above", near: 6984.2, beyond: 6949 } as const;
  assert.deepEqual(gradeAction(g, [bar(6990, 7010, 7000)]), { reached: false, held: null });
  assert.deepEqual(gradeAction(g, [bar(6990, 7010, 7000), bar(6940, 6995, 6950)]), { reached: true, held: true }, "a wick past it is not a close past it");
  assert.deepEqual(gradeAction(g, [bar(6980, 7010, 7000), bar(6940, 6990, 6948), bar(6948, 7020, 7015)]), { reached: true, held: false }, "a later recovery does not undo it");
  const up = { from: "below", near: 7030, beyond: 7061.12 } as const;
  assert.deepEqual(gradeAction(up, [bar(7000, 7029.9, 7020)]), { reached: false, held: null });
  assert.deepEqual(gradeAction(up, [bar(7000, 7030, 7020), bar(7010, 7070, 7061)]), { reached: true, held: true });
  assert.deepEqual(gradeAction(up, [bar(7050, 7090, 7080)]), { reached: true, held: false }, "a gap straight through");
});

test("Today is saved once in its slot and counted only after the close, on bars after the save", async () => {
  const d = await deps(planOf("daily"));
  const store = await d.store();
  const plans = { ...d, plan: async (v: string) => (v === "daily" ? planOf("daily") : weekPlan(1)), map: async (n: number) => ({ map: composeOdteMap(fwd({ asOf: new Date(n).toISOString() }), { edition: "personal" }), reason: null }) };
  assert.deepEqual(await saveDueActions(at(MON, 9, 34), plans), [], "before the slot");
  const savedAt = at(MON, 9, 35) + 20_000;
  assert.deepEqual(await saveDueActions(savedAt, plans), [`daily:${MON}`]);
  assert.deepEqual(await saveDueActions(at(MON, 9, 40), plans), [], "the first read is the one kept");
  assert.equal(store.rows().length, 3);
  // 1-minute bars of the whole session: under the floor zone's limit at 9:31 (before the save), then the floor reached at
  // noon and held; the ceiling never reached; the turning point never reached.
  const minutes = Array.from({ length: 390 }, (_, i) => ({ t: at(MON, 9, 30) + i * 60_000, open: 7000, high: 7005, low: 6995, close: 7000 }));
  Object.assign(minutes[1], { low: 6900, close: 6900, high: 7100 });
  Object.assign(minutes[150], { low: 6975, close: 6985 });
  let asked = 0;
  const bars = (m = minutes): (() => Promise<GradeDeps>) => async () => { asked++; return { dailyBars: async () => [], minuteBars: async () => m }; };
  assert.equal(await gradeDueActions(at(MON, 15, 59), store, bars()), 0);
  assert.equal(await gradeDueActions(at(MON, 16, 29), store, bars()), 0);
  assert.equal(asked, 0, "no bars are read before the window has settled");
  assert.equal(await gradeDueActions(at(MON, 16, 31), store, bars(minutes.slice(0, 380))), 0, "a tape that stops short is left waiting");
  assert.equal(await gradeDueActions(at(MON, 16, 31), store, bars(minutes.filter((_, i) => i < 100 || i > 160))), 0, "a gap in the tape is left waiting");
  assert.equal(actionCounts(store.rows()).get("daily:buy:floor")!.waiting, 1);
  assert.equal(await gradeDueActions(at(MON, 16, 31), store, bars()), 3);
  const c = actionCounts(store.rows());
  assert.deepEqual(c.get("daily:buy:floor"), { saved: 1, settled: 1, reached: 1, held: 1, notCounted: 0, waiting: 0 });
  assert.deepEqual(c.get("daily:sell:ceiling"), { saved: 1, settled: 1, reached: 0, held: 0, notCounted: 0, waiting: 0 });
  assert.equal(await gradeDueActions(at(MON, 17, 0), store, bars()), 0, "counted once");
  assert.equal(actionCounts(store.rows(), "another version").size, 0, "another version's counts are never added in");
  assert.equal(actionCounts(store.rows().map((r) => ({ ...r, rulesVersion: "1 (2026-12-27)" }))).size, 0, "counts under rule version 1 stay apart");
  const shown = await levelActionsFor("daily", planOf("daily"), NOW, d, {});
  assert.match(shown!.rows.find((r) => r.role === "floor")!.record, /1 session settled, reached 1 time, held 1/);
});

test("the Week is saved before its first open and counted on every session's daily bar", async () => {
  const sat = at("2026-12-12", 11);
  const plan = weekPlan(1, 7045, (i) => { i.nowMs = sat; });
  const d = await deps(plan);
  const store = await d.store();
  assert.deepEqual(await saveDueActions(sat, d), [`weekly:${MON}`]);
  const days = ["14", "15", "16", "17", "18"].map((x) => ({ date: `2026-12-${x}`, open: 7066, high: 7080, low: 7050, close: 7070 }));
  Object.assign(days[2], { low: 7030, close: 7040 }); // the floor reached on Wednesday, closing above its limit
  Object.assign(days[4], { low: 7000, close: 7010 }); // Friday closes under it, and through the turning point
  const bars = (b = days) => async (): Promise<GradeDeps> => ({ dailyBars: async () => b, minuteBars: async () => [] });
  assert.equal(await gradeDueActions(at("2026-12-17", 17), store, bars()), 0, "the week is not over");
  assert.equal(await gradeDueActions(at("2026-12-18", 16, 31), store, bars(days.slice(0, 4))), 0, "Friday's bar is not in");
  assert.equal(await gradeDueActions(at("2026-12-18", 16, 31), store, bars()), 3);
  const c = actionCounts(store.rows());
  assert.deepEqual([c.get("weekly:buy:floor")!.reached, c.get("weekly:buy:floor")!.held], [1, 0]);
  assert.equal(c.get("weekly:sell:ceiling")!.reached, 0);
  // 7,023 x 0.997 = 7,001.93: a close at 7,010 is not past the turning point's own 0.3%.
  assert.deepEqual([c.get("weekly:watch:hold")!.reached, c.get("weekly:watch:hold")!.held], [1, 1]);
});

test("a label read with the price at its level is saved and never counted", async () => {
  const sat = at("2026-12-12", 11);
  const plan = weekPlan(1, 7060, (i) => { i.nowMs = sat; });
  const store = await memory();
  await saveDueActions(sat, { ...(await deps(plan)), store: async () => store });
  assert.equal(await gradeDueActions(at("2026-12-18", 16, 31), store, async () => ({ dailyBars: async () => ["14", "15", "16", "17", "18"].map((x) => ({ date: `2026-12-${x}`, open: 7066, high: 7080, low: 7050, close: 7070 })), minuteBars: async () => [] })), 2);
  const c = actionCounts(store.rows()).get("weekly:buy:floor")!;
  assert.deepEqual([c.saved, c.settled, c.notCounted], [1, 0, 1]);
  assert.match(actionRecordText(c, "weekly"), /No record yet \(1 week not counted\)/);
});

test("rules version 3: a Week label's side is the Signals map's, says so, and is never counted with version 2's", async () => {
  assert.deepEqual(LEVEL_ACTION_RULES_VERSION, { daily: "2 (2026-12-27)", weekly: "3 (2026-12-28)" }, "Today's rules did not change, so its count goes on");
  assert.deepEqual([today().version, week(weekPlan(1)).version], ["2 (2026-12-27)", "3 (2026-12-28)"]);
  // A side that is Heatseeker's own count gets no label at all, whichever way it points.
  for (const sign of [1, -1] as const) {
    const a = week(planOf("weekly", (i) => { i.heat.sign = sign; }));
    assert.deepEqual([a.rows.length, a.reason], [0, "dealer sign is not from the Signals map"]);
  }
  for (const r of week(weekPlan(1)).rows) assert.ok(actionDetail(r, "weekly").includes(WEEK_SIDE_RULE));
  assert.match(WEEK_SIDE_RULE, /comes from the Signals map.*Rules version 3 \(December 28, 2026\).*Heatseeker's own count.*left out of this count/);
  for (const r of today().rows) assert.ok(!actionDetail(r, "daily").includes(WEEK_SIDE_RULE), "Today's side was always the 0DTE map's");
  // The same label in two weeks, one saved under each version, both reached: each version counts its own week only.
  const store = await memory(), a = week(weekPlan(1));
  const save = (version: string, mon: string, fri: string) => store.save({ ...a, version, windowKey: `weekly:${mon}` }, { startIso: mon, endIso: fri }, at(mon, 8));
  assert.ok(save("2 (2026-12-27)", "2026-12-07", "2026-12-11"));
  assert.ok(save(LEVEL_ACTION_RULES_VERSION.weekly, "2026-12-14", "2026-12-18"));
  const day = today();
  assert.ok(store.save(day, { startIso: MON, endIso: MON }, NOW), "a Today label saved under version 2");
  for (const x of store.rows()) store.grade(x, { reached: true, held: x.rulesVersion.startsWith("2") }, NOW);
  const one = (v?: string) => { const c = actionCounts(store.rows(), v).get("weekly:buy:floor")!; return [c.saved, c.reached, c.held]; };
  assert.deepEqual(one(), [1, 1, 0]);
  assert.equal(actionCounts(store.rows()).get(day.rows[0].ruleId)!.saved, 1, "Today's version 2 labels still count");
  assert.deepEqual(one("2 (2026-12-27)"), [1, 1, 1]);
});

// ── The layout scan's examples ──────────────────────────────────────────────

test("the phone scan's examples (tests/ux/level-actions.json) are these rules' own output, beside the plan they were read from", () => {
  // The 0DTE plan drawn with the map's own prices, so the tiles and the labels name one set.
  const day = planOf("daily", (i) => {
    const m = i.model!;
    m.spot = 7000; m.pricedMove = { ...m.pricedMove!, hi: 7040, lo: 6960 };
    for (const [k, v] of [["zeroGamma", 6930], ["callWall", 7030], ["putWall", 6980], ["dominantMag", 6980]] as const) m.levels.find((l) => l.kind === k)!.price = v;
    i.heat.sign = 1;
  });
  const dayShort = { ...day, dealer: { ...day.dealer, sign: -1 as const }, hold: { ...day.hold!, price: 7050 } };
  const plans: Record<string, GamePlan> = { "today-long": day, "today-pocket": day, "today-short": dayShort, "week-long": weekPlan(1), "week-short": weekPlan(-1, 6883), "week-none": weekPlan(null) };
  const actions = (a: LevelActions): LevelActionsReply => ({ ...a, rows: a.rows.map((r) => ({ ...r, record: actionRecordText(null, a.view), related: null })) });
  const want = Object.fromEntries(CASES.map(([k, a]) => [k, { ...plans[k], actions: actions(a) }]));
  assert.equal(want["today-long"].actions.version, LEVEL_ACTION_RULES_VERSION.daily);
  const file = join(ROOT, "tests/ux/level-actions.json");
  if (process.env.WRITE_LEVEL_ACTIONS) writeFileSync(file, JSON.stringify(want, null, 1) + "\n");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), JSON.parse(JSON.stringify(want)));
});
