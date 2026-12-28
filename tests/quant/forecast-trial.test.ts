// R-M1: the test that decides whether a trained forecast may be drawn (server/forecastTrial.ts). Every session here is
// made up, with a known answer: the closes hold a planted signal or none, so what each model deserves is known.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FIRST_LOOK, SESSIONS_NEEDED, TRAIN_SESSIONS, asOf, futureProbe, judge as judgeMade, lineLoss, linesToday, lookAt, noChangeLines, usableSessions, withOtherFuture,
  type FitRow, type ForecastModel, type Lines, type TrialSession,
} from "../../server/forecastTrial";
import { nextTradingDay, sessionCloseMs, sessionOpenMs } from "../../shared/exchangeCalendar";

/** The models here keep nothing between judgements, except where a test makes its own factory. */
const judge = (m: ForecastModel, rec: readonly TrialSession[]) => judgeMade(() => m, rec);
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Made-up sessions. `signal`: the share of each day's move already told by the gap between the morning price and the options' middle line. */
function made(n: number, seed: number, signal = 0): TrialSession[] {
  const r = rng(seed), out: TrialSession[] = [];
  let day = "2026-01-05", spot = 6800;
  for (let i = 0; i < n; i++) {
    const vol = 0.008, hint = normal(r), noise = normal(r);
    const close = spot * Math.exp(vol * (Math.sqrt(signal) * hint + Math.sqrt(1 - signal) * noise));
    const base = spot * (1 + 0.0001 * hint), open = sessionOpenMs(day)!;
    out.push({ day, savedMs: open + 30 * 60_000, quotedMs: open + 29 * 60_000, spot, option: { lower: base * (1 - 0.6745 * vol), base, upper: base * (1 + 0.6745 * vol) }, close });
    spot = close * (1 + 0.002 * normal(r));
    day = nextTradingDay(day);
  }
  return out;
}
const around = (mid: number, half: number): Lines => ({ lower: mid * (1 - half), base: mid, upper: mid * (1 + half) });
/** Fits one slope and the usual miss, by least squares: a small honest learner. */
function slopeModel(name: string, input: ForecastModel["inputs"], version = 1): ForecastModel {
  return {
    name, version, inputWords: ["made up"], inputs: input,
    fit: (rows: readonly FitRow[]) => {
      const xy = rows.map((s) => [s.inputs.x, s.close / s.spot - 1]);
      const b = xy.reduce((a, [x, y]) => a + x * y, 0) / (xy.reduce((a, [x]) => a + x * x, 0) || 1);
      const miss = xy.map(([x, y]) => Math.abs(y - b * x)).sort((p, q) => p - q)[xy.length >> 1];
      return ({ inputs, spot }) => around(spot * (1 + b * inputs.x), miss);
    },
  };
}
const honest = slopeModel("honest", (rec, i) => ({ x: (rec[i].option.base / rec[i].spot - 1) * 10_000 }));

test("too few sessions: no verdict before 60, and the first 40 are never the test", () => {
  assert.equal(SESSIONS_NEEDED, 60);
  const v = judge(honest, made(59, 1, 0.5));
  assert.equal(v.state, "too few sessions");
  assert.deepEqual(v.why, ["It has 59 of the 60 recorded sessions it needs."]);
  const s = made(60, 1, 0.5), w = judge(honest, s);
  assert.equal(w.judged, FIRST_LOOK);
  assert.equal(w.from, s[TRAIN_SESSIONS].day);
  assert.equal(w.to, s[59].day);
});

test("a model with a real signal passes: the test does not refuse everything", () => {
  let passed = 0;
  for (let k = 0; k < 20; k++) if (judge(honest, made(200, 100 + k, 0.55)).state === "passed") passed++;
  assert.ok(passed >= 18, `${passed} of 20`);
});

test("a cheating model that reads its own session's close is caught, however little it peeks", () => {
  for (const peek of [1, 0.3, 0.05]) {
    const cheat = slopeModel("cheat", (rec, i) => ({ x: peek * (rec[i].close / rec[i].spot - 1) + (1 - peek) * 0.001 * ((i * 7) % 5 - 2) }));
    const v = judge(cheat, made(200, 7));
    assert.equal(v.state, "refused");
    assert.match(v.why[0], /sees the future/, `peek ${peek}`);
  }
});

test("a cheating model that reads a later session, or learns from the whole record, is caught", () => {
  const next = slopeModel("next open", (rec, i) => ({ x: (rec[i + 1]?.spot ?? rec[i].spot) / rec[i].spot - 1 }));
  assert.match(judge(next, made(120, 8)).why[0], /sees the future/);
  // Scaled by the average move of every session, the unseen ones too: a common honest mistake.
  const scaled = slopeModel("scaled", (rec, i) => ({ x: (rec[i].option.base / rec[i].spot - 1) / (rec.reduce((a, s) => a + Math.abs(s.close / s.spot - 1), 0) / rec.length) }));
  assert.match(judge(scaled, made(120, 9, 0.55)).why[0], /sees the future/);
});

test("a cheating model that keeps the record aside and reads the close when it predicts is caught", () => {
  for (const share of [0.4, 0.1]) {
    let kept: readonly TrialSession[] = [];
    const stash: ForecastModel = { name: "stash", version: 1, inputWords: [], inputs: (rec, i) => { kept = rec; return { i }; }, fit: () => ({ spot, inputs }) => around(spot + (kept[inputs.i].close - spot) * share, 0.004) };
    const v = judge(stash, made(200, 21));
    assert.equal(v.state, "refused");
    assert.match(v.why[0], /its lines changed when only later prices were changed/);
  }
});

test("a cheating model that builds one table from the whole record and keeps it is refused, and is never handed that record", () => {
  // A plain cache: the first record it sees, kept by day, holding part of each day's own move.
  const handed: number[] = [];
  const cached = (): ForecastModel => {
    let table: Map<string, number> | null = null;
    return {
      name: "cached", version: 1, inputWords: [],
      inputs: (rec, i) => { handed.push(rec.length - 1 - i); table ??= new Map(rec.map((s, k) => [s.day, (s.close / s.spot - 1) * 0.4 + 0.004 * Math.sin(k * k * 2.3)])); return { x: table.get(rec[i].day)! }; },
      fit: honest.fit,
    };
  };
  for (let k = 0; k < 10; k++) {
    const rec = made(200, 300 + k), probe = futureProbe(cached, rec);
    assert.match(probe.why ?? "", /sees the future/);
    assert.equal(judgeMade(cached, rec).state, "refused");
  }
  // Without the probe it has nothing to read: each morning is handed over with no later session and no close.
  const rec = made(5, 41), morning = asOf(rec, 2);
  assert.deepEqual([morning.length, morning[2].close, morning[1].close], [3, rec[2].spot, rec[1].close]);
  // The rest of the trial, with the probe left out of its source: the cache alone does not pass.
  const src = readFileSync(new URL("../../server/forecastTrial.ts", import.meta.url), "utf8");
  assert.equal(src.match(/, true\)/g)?.length, 1, "the whole record is asked for in one place, the probe");
  assert.equal(src.match(/m\.inputs\(copy\(rows\)/g)?.length, 3, "and handed over by hand only inside it");
});

test("a cheating model that reads a ratio inside the next morning is caught: the changed future keeps no ratio", () => {
  const next = (f: (s: TrialSession) => number) => slopeModel("next", (rec, i) => ({ x: rec[i + 1] ? Math.round(f(rec[i + 1]) * 1e6) / 1e6 : 0 }));
  for (const f of [(s: TrialSession) => s.option.base / s.spot - 1, (s: TrialSession) => (s.option.upper - s.option.lower) / s.spot, (s: TrialSession) => (s.option.upper - s.option.base) / (s.option.base - s.option.lower), (s: TrialSession) => s.close / s.spot - 1]) {
    for (let k = 0; k < 5; k++) assert.match(judge(next(f), made(200, 30 + k)).why[0], /sees the future/);
  }
  const rec = made(12, 40);
  for (const kind of [0, 1] as const) for (const s of withOtherFuture(rec, 3, kind)) assert.ok(s.option.lower < s.option.base && s.option.base < s.option.upper, "still a plausible morning");
});

test("a cheating model that carries the answers with it is caught as too good to be true", () => {
  const rec = made(120, 10), answers = new Map(rec.map((s) => [s.spot, s.close]));
  const oracle: ForecastModel = { name: "oracle", version: 1, inputWords: [], inputs: () => ({}), fit: () => ({ spot }) => around(answers.get(spot) ?? spot, 0.001) };
  assert.equal(futureProbe(() => oracle, rec).passed, true, "no change of the record shows it");
  const v = judge(oracle, rec);
  assert.equal(v.state, "refused");
  assert.match(v.why[0], /too good to be true/);
});

test("useless models are refused: luck passes far fewer than 1 in 20, even when asked again at every size", () => {
  let lucky = 0; const N = 150;
  for (let k = 0; k < N; k++) {
    const rec = made(200, 1000 + k), r = rng(5000 + k), noise = rec.map(() => normal(r));
    const useless = slopeModel("useless", (_rec, i) => ({ x: noise[i] }));
    if ([60, 80, 120, 200].some((n) => judge(useless, rec.slice(0, n)).state === "passed")) lucky++;
  }
  assert.ok(lucky <= 4, `${lucky} of ${N}`);
  // Copying either baseline is not beating it.
  const copyOptions: ForecastModel = { name: "copy", version: 1, inputWords: [], inputs: () => ({}), fit: () => ({ option }) => ({ ...option }) };
  assert.match(judge(copyOptions, made(120, 11)).why.join(" "), /did not beat the option-priced range/);
  const still: ForecastModel = { name: "still", version: 1, inputWords: [], inputs: () => ({}), fit: (rows) => ({ spot }) => noChangeLines(rows, spot) };
  assert.match(judge(still, made(120, 11)).why.join(" "), /did not beat no change/);
});

test("beating only one baseline is not enough", () => {
  // Options priced three times too wide: a model that beats them and nothing else.
  const rec = made(120, 12).map((s) => ({ ...s, option: around(s.spot, 0.6745 * 0.024) }));
  const still: ForecastModel = { name: "still", version: 1, inputWords: [], inputs: () => ({}), fit: (rows) => ({ spot }) => noChangeLines(rows, spot) };
  const v = judge(still, rec);
  assert.equal(v.state, "refused");
  assert.deepEqual(v.against.map((a) => a.passed), [true, false]);
});

test("a model that answers only some days, answers differently twice, or fails is refused", () => {
  const some: ForecastModel = { ...honest, fit: (rows) => { const p = honest.fit(rows); return (x) => (x.inputs.x > 0 ? p(x) : null); } };
  assert.match(judge(some, made(120, 13, 0.55)).why[0], /no usable lines/);
  let n = 0;
  assert.match(judge({ ...honest, inputs: () => ({ x: n++ }) }, made(120, 13)).why[0], /two different answers/);
  assert.match(judge({ ...honest, fit: () => { throw new Error("broken"); } }, made(120, 13)).why[0], /failed while being judged/);
});

test("the looks are at 20, 40, 80 and a later version needs more", () => {
  assert.deepEqual([19, 20, 39, 40, 79, 80, 200].map((x) => lookAt(x)?.n ?? null), [null, 20, 20, 40, 40, 80, 160]);
  const rec = made(100, 104, 0.4);
  assert.equal(judge(honest, rec).state, "passed");
  assert.equal(judge({ ...honest, version: 1_000_000 }, rec).state, "refused");
});

test("rows the trial may not use are dropped: saved after the close, quoted after the save, twice in a day", () => {
  const rec = made(5, 14);
  const bad = [{ ...rec[0], savedMs: sessionCloseMs(rec[0].day)! }, { ...rec[1], quotedMs: rec[1].savedMs + 1 }, rec[2], { ...rec[2], savedMs: rec[2].savedMs + 1 }, { ...rec[3], close: NaN }, { ...rec[4], day: "2026-01-10" }];
  assert.deepEqual(usableSessions(bad).map((s) => s.day), [rec[2].day]);
});

test("the loss and the changed future, by hand", () => {
  // close 110, lines 90 / 100 / 120: .25*20 + .5*10 + .25*10 = 12.5, over 3 and the price 100.
  assert.ok(Math.abs(lineLoss({ lower: 90, base: 100, upper: 120 }, 110, 100) - 12.5 / 300) < 1e-12);
  assert.deepEqual(noChangeLines([{ spot: 100, close: 101 }, { spot: 100, close: 98 }, { spot: 100, close: 103 }], 200), { lower: 196, base: 200, upper: 204 });
  const rec = made(6, 15), alt = withOtherFuture(rec, 3);
  assert.deepEqual(alt.slice(0, 3), rec.slice(0, 3));
  assert.equal(alt[3].spot, rec[3].spot, "the morning itself is known");
  assert.notEqual(alt[3].close, rec[3].close);
  assert.notEqual(alt[4].spot, rec[4].spot);
});

test("today's lines come from the fit that was judged, and never from a close", () => {
  const rec = made(61, 16, 0.55), { close: _c, ...now } = rec[60];
  const l = linesToday(() => honest, rec.slice(0, 60), now)!;
  assert.ok(l.lower < l.base && l.base < l.upper);
  assert.deepEqual(linesToday(() => honest, rec, now), l, "a row for today with its close in it changes nothing");
  assert.equal(linesToday(() => honest, rec.slice(0, 59), now), null);
});

test("no key, no request, no clock and no timer in the trial or the model slot", () => {
  for (const f of ["server/forecastTrial.ts", "server/forecastModel.ts"]) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    assert.doesNotMatch(src, /process\.env|API_KEY|fetch\(|setInterval|setTimeout|Date\.now|openai|anthropic/i, f);
  }
});
