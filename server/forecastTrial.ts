// server/forecastTrial.ts
//
// The test that decides whether a trained forecast may be drawn on the Models tab (owner's review of Sunday, December
// 20, 2026, R-M1; AGENTS.md, "Forward model on the Models tab"). Pure: no database, no network, no clock, no model key.
// No model is registered (server/forecastModel.ts), so today it is only run by tests/quant/forecast-trial.test.ts.
//
// What is forecast: one session's close, from that morning's saved SPX read, as three lines a quarter, a half and three
// quarters of closes are said to be under. The rows are the priced paths the Models tab saves (server/modelsRecord.ts).
//
// A model may show only when all of this holds, on sessions it never saw:
//   1. Enough sessions: the first TRAIN_SESSIONS are for fitting, the later ones are never handed to `fit`. Time order,
//      never shuffled. A forecast and its close are the same session, so no fitted outcome runs into the test part.
//   2. It is never handed the future: each morning it gets the record up to that morning, its own close left out (asOf),
//      and every judgement starts a new model. And it must not want it (futureProbe): everything the model could not have known on a morning is changed (that
//      session's close and every later session) and its inputs and lines must come out the same. This is where leaks
//      come from in practice, so in the probe alone `inputs` is given the whole record, as a real feature builder reads a
//      whole database.
//   3. Not too good: a middle line whose usual miss is under half of "no change" on unseen sessions is refused until a
//      person has found out why. It catches a model that carries the answers with it, which no change of the record shows.
//   4. It beats both baselines by MARGIN, and by more than luck (one-sided paired t test on each session's loss):
//        - the option-priced lines saved the same morning;
//        - no change: today's price, with the usual size of the fitting sessions' moves around it.
//   5. It is looked at only at 20, 40, 80, ... unseen sessions, and the chance allowed for luck is halved at each look
//      and divided by the version number. Asking again every day, or with version after version, passes a useless model
//      sooner or later.
// What it cannot catch: a leak in the saved record itself (a price stamped earlier than it was read) that is too small
// for check 3. The record's times are checked in usableSessions, and its price against the minute bars around its quote
// time in server/modelsRecord.ts trial().
import { sessionCloseMs, sessionOpenMs } from "../shared/exchangeCalendar";
import { studentTCdf } from "./edgeStatsMath";
import { dieboldMariano } from "./stats";

export const TRAIN_SESSIONS = 40;
export const FIRST_LOOK = 20;
/** Recorded sessions before any model can be judged: "about 60". */
export const SESSIONS_NEEDED = TRAIN_SESSIONS + FIRST_LOOK;
export const MARGIN = 0.02;
export const LUCK = 0.05;
export const TOO_GOOD = 0.5;

export interface Lines { lower: number; base: number; upper: number }
export interface TrialSession {
  day: string;
  /** When the row was saved, and when its option prices were quoted. */
  savedMs: number; quotedMs: number;
  spot: number; option: Lines;
  close: number;
}
export type Inputs = Readonly<Record<string, number>>;
export interface FitRow { day: string; inputs: Inputs; spot: number; option: Lines; close: number }
export type Predict = (x: { inputs: Inputs; spot: number; option: Lines }) => Lines | null;
export interface ForecastModel {
  name: string;
  /** 1 for the first ever judged; every new version makes the test stricter. */
  version: number;
  /** What goes in, in plain words, for the card. */
  inputWords: readonly string[];
  /** The inputs of session `i`, from the record as handed over (asOf: nothing after that morning, except in the probe). */
  inputs: (record: readonly TrialSession[], i: number) => Inputs;
  fit: (rows: readonly FitRow[]) => Predict;
}

/** Makes one model, new each time: what one judgement leaves behind in a model cannot reach the next. */
export type MakeModel = () => ForecastModel;

const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const okLines = (l: Lines | null | undefined): l is Lines => !!l && ok(l.lower) && ok(l.base) && ok(l.upper) && l.lower <= l.base && l.base <= l.upper;

/** The sessions a trial may use: in date order, one a day, read and saved inside their own session. The rest are dropped, never repaired. */
export function usableSessions(rows: readonly TrialSession[]): TrialSession[] {
  const seen = new Set<string>();
  return rows.slice().sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.savedMs - b.savedMs)).filter((s) => {
    const open = sessionOpenMs(s.day), close = sessionCloseMs(s.day);
    if (open == null || close == null || seen.has(s.day)) return false;
    if (!(s.savedMs >= open && s.savedMs < close && s.quotedMs <= s.savedMs && s.quotedMs >= open)) return false;
    if (!ok(s.spot) || !ok(s.close) || !okLines(s.option)) return false;
    seen.add(s.day);
    return true;
  });
}

const QUARTERS = [["lower", 0.25], ["base", 0.5], ["upper", 0.75]] as const;
/** The pinball loss of three lines against one close, as a share of the price: lower is better. */
export function lineLoss(l: Lines, close: number, spot: number): number {
  let s = 0;
  for (const [k, q] of QUARTERS) { const d = close - l[k]; s += Math.max(q * d, (q - 1) * d); }
  return s / 3 / spot;
}
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: readonly number[]) => { const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** No change: the price as it is, with half of the fitting sessions' moves inside the outer lines. */
export function noChangeLines(train: readonly Pick<TrialSession, "spot" | "close">[], spot: number): Lines {
  const m = median(train.map((s) => Math.abs(s.close / s.spot - 1)));
  return { lower: spot * (1 - m), base: spot, upper: spot * (1 + m) };
}

const copy = (rows: readonly TrialSession[]): TrialSession[] => rows.map((s) => ({ ...s, option: { ...s.option } }));
/** The record as it stood on the morning of session `i`: nothing after it, and its own close not known (its price in the place). */
export const asOf = (rows: readonly TrialSession[], i: number): TrialSession[] => copy(rows.slice(0, i + 1)).map((s, k) => (k === i ? { ...s, close: s.spot } : s));
/** `whole`: only the probe hands over the later sessions, to see whether a model reads them. */
const fitRows = (m: ForecastModel, rec: readonly TrialSession[], upTo: number, whole = false): FitRow[] =>
  rec.slice(0, upTo).map((s, i) => ({ day: s.day, inputs: { ...m.inputs(whole ? rec : asOf(rec, i), i) }, spot: s.spot, option: { ...s.option }, close: s.close }));

/**
 * The record as it could be on the morning of session `i`: its close and everything later replaced by other plausible
 * prices. Each later session's price, middle and width move by amounts of their own, so no ratio between them survives:
 * scaling a session by one figure left "the next morning's middle over its price" as it was. `kind`: two different futures.
 */
export function withOtherFuture(rows: readonly TrialSession[], i: number, kind: 0 | 1 = 0): TrialSession[] {
  return copy(rows).map((s, k) => {
    if (k < i) return s;
    const j = k + 7 * kind, close = 1 + (j % 2 ? -1 : 1) * (0.011 + 0.003 * (j % 5));
    if (k === i) return { ...s, close: s.close * close };
    const price = 1 + (j % 3 ? 0.017 : -0.013), mid = 1 + (j % 2 ? 0.0011 : -0.0013) * (1 + (j % 3)), width = 1 + (j % 4 < 2 ? 0.35 : -0.25) * (1 - 0.1 * (j % 3));
    const base = s.option.base * price * mid;
    return {
      ...s, spot: s.spot * price, close: s.close * price * close, savedMs: s.savedMs + (kind ? 60_000 : -60_000) * (1 + (j % 3)), quotedMs: s.quotedMs + (kind ? 60_000 : -60_000) * (1 + (j % 3)),
      option: { lower: base - (s.option.base - s.option.lower) * price * width, base, upper: base + (s.option.upper - s.option.base) * price * width * (j % 2 ? 1.1 : 0.9) },
    };
  });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export interface ProbeResult { passed: boolean; why: string | null; day: string | null }
/**
 * Check 2. Every session from the first is asked: a leak in a fitting session teaches the model what it cannot have. The
 * inputs and the lines are both compared, the lines after the model was handed the changed record: one that keeps the
 * record aside and reads the close from it when it predicts has honest-looking inputs.
 */
export function futureProbe(make: MakeModel, rows: readonly TrialSession[], trainN: number = TRAIN_SESSIONS): ProbeResult {
  const bad = (why: string, day: string): ProbeResult => ({ passed: false, why, day });
  const m = make(), fitted = (x: ForecastModel, rec: readonly TrialSession[]) => x.fit(fitRows(x, rec, trainN, true));
  const p = fitted(m, copy(rows)), again = fitted(m, copy(rows));
  for (let i = 0; i < rows.length; i++) {
    const s = rows[i], as = () => ({ spot: s.spot, option: { ...s.option } });
    const first = m.inputs(copy(rows), i), line = p({ inputs: first, ...as() });
    const second = m.inputs(copy(rows), i);
    if (!same(first, second) || !same(line, again({ inputs: second, ...as() }))) return bad("the same morning gave two different answers", s.day);
    for (const kind of [0, 1] as const) {
      const other = m.inputs(withOtherFuture(rows, i, kind), i);
      if (!same(first, other)) return bad("its inputs changed when only later prices were changed, so it sees the future", s.day);
      if (!same(line, p({ inputs: other, ...as() }))) return bad("its lines changed when only later prices were changed, so it sees the future", s.day);
    }
  }
  // The fitting must not reach past its rows either: another future, the same fit.
  for (const kind of [0, 1] as const) {
    const q = fitted(m, withOtherFuture(rows, trainN, kind));
    for (let i = trainN; i < rows.length; i++) {
      const s = rows[i], x = { inputs: m.inputs(copy(rows), i), spot: s.spot, option: { ...s.option } };
      if (!same(p(x), q(x))) return bad("what it learned changed when only later prices were changed, so it sees the future", s.day);
    }
  }
  // A model that builds a table from the first record it sees and keeps it answers every changed future from the old table.
  // So new models are started on the changed one, at the first, a middle and the last unseen session.
  for (const i of new Set([trainN, (trainN + rows.length) >> 1, rows.length - 1])) {
    if (i < trainN || i >= rows.length) continue;
    const s = rows[i], one = make(), two = make(), ask = (x: ForecastModel, rec: TrialSession[]) => { const f = fitted(x, rec), inputs = x.inputs(rec, i); return [inputs, f({ inputs, spot: s.spot, option: { ...s.option } })]; };
    if (!same(ask(one, copy(rows)), ask(two, withOtherFuture(rows, i)))) return bad("a new model started on other later prices gave other lines, so it sees the future", s.day);
  }
  return { passed: true, why: null, day: null };
}

export interface Against { name: string; better: number; p: number | null; passed: boolean }
export interface Verdict {
  state: "too few sessions" | "refused" | "passed";
  /** Why it is refused, or how many sessions are missing; plain sentences. */
  why: string[];
  sessions: number;
  /** The unseen sessions judged at the last look, and their first and last day. */
  judged: number; from: string | null; to: string | null;
  against: Against[];
  /** Of the judged closes, how many fell inside the outer lines (half would be right). */
  inside: number;
}

/** The unseen sessions counted at the last look (20, 40, 80, ...), and which look that is, from 0. Null before the first. */
export function lookAt(unseen: number): { n: number; k: number } | null {
  if (unseen < FIRST_LOOK) return null;
  let n = FIRST_LOOK, k = 0;
  while (n * 2 <= unseen) { n *= 2; k++; }
  return { n, k };
}

export function judge(make: MakeModel, given: readonly TrialSession[]): Verdict {
  const all = usableSessions(given);
  const look = lookAt(all.length - TRAIN_SESSIONS);
  const base: Verdict = { state: "refused", why: [], sessions: all.length, judged: 0, from: null, to: null, against: [], inside: 0 };
  if (!look) return { ...base, state: "too few sessions", why: [`It has ${all.length} of the ${SESSIONS_NEEDED} recorded sessions it needs.`] };
  const rows = all.slice(0, TRAIN_SESSIONS + look.n), train = rows.slice(0, TRAIN_SESSIONS), test = rows.slice(TRAIN_SESSIONS);
  const out: Verdict = { ...base, judged: test.length, from: test[0].day, to: test[test.length - 1].day };
  try {
    const probe = futureProbe(make, rows);
    if (!probe.passed) return { ...out, why: [`Refused: ${probe.why} (${probe.day}).`] };
    // A new model, handed one morning at a time: whatever it keeps, there is no later price in it.
    const m = make(), predict = m.fit(fitRows(m, rows, TRAIN_SESSIONS));
    const lines = test.map((s, i) => predict({ inputs: m.inputs(asOf(rows, TRAIN_SESSIONS + i), TRAIN_SESSIONS + i), spot: s.spot, option: { ...s.option } }));
    // A model that answers only when it likes would be judged on its easy days.
    if (!lines.every(okLines)) return { ...out, why: ["Refused: it gave no usable lines for at least one session."] };
    const got = lines as Lines[];
    out.inside = test.filter((s, i) => s.close >= got[i].lower && s.close <= got[i].upper).length;
    const miss = mean(test.map((s, i) => Math.abs(s.close - got[i].base) / s.spot)), still = mean(test.map((s) => Math.abs(s.close / s.spot - 1)));
    if (miss < TOO_GOOD * still) return { ...out, why: [`Refused: too good to be true. Its middle line missed by ${Math.round((miss / still) * 100)}% of the usual move; it is not shown until a person has found out why.`] };
    const mine = test.map((s, i) => lineLoss(got[i], s.close, s.spot));
    const allowed = LUCK / 2 ** (look.k + 1) / Math.max(1, Math.floor(m.version));
    for (const [name, of] of [["the option-priced range", (s: TrialSession) => s.option], ["no change", (s: TrialSession) => noChangeLines(train, s.spot)]] as const) {
      const theirs = test.map((s) => lineLoss(of(s), s.close, s.spot));
      const dm = dieboldMariano(mine.map((x, i) => x - theirs[i]));
      // Steady to the last digit: not a finding of skill, whatever its sign.
      const p = dm.stat == null || !Number.isFinite(dm.stat) ? null : studentTCdf(dm.stat, test.length - 1);
      const better = 1 - mean(mine) / mean(theirs);
      out.against.push({ name, better, p, passed: better >= MARGIN && p != null && p < allowed });
    }
    const bad = out.against.filter((a) => !a.passed);
    if (!bad.length) return { ...out, state: "passed" };
    return { ...out, why: bad.map((a) => `Refused: it did not beat ${a.name} by more than luck on ${test.length} sessions it never saw (${a.better >= 0 ? `${(a.better * 100).toFixed(1)}% better` : `${(-a.better * 100).toFixed(1)}% worse`}).`) };
  } catch (e: any) {
    return { ...out, why: [`Refused: it failed while being judged (${String(e?.message ?? e).slice(0, 80)}).`] };
  }
}

/** One morning's lines from a model fitted on the first TRAIN_SESSIONS alone, the same fit that was judged. */
export function linesToday(make: MakeModel, given: readonly TrialSession[], now: Omit<TrialSession, "close">): Lines | null {
  const past = usableSessions(given).filter((s) => s.day < now.day);
  if (past.length < SESSIONS_NEEDED) return null;
  // Today's close is not known: the record a model reads holds the price in its place.
  const rec = [...copy(past), { ...now, option: { ...now.option }, close: now.spot }];
  const m = make(), l = m.fit(fitRows(m, rec, TRAIN_SESSIONS))({ inputs: m.inputs(asOf(rec, rec.length - 1), rec.length - 1), spot: now.spot, option: { ...now.option } });
  return okLines(l) ? l : null;
}
