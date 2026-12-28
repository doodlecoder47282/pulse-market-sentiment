// shared/engineLive.ts
//
// The live answer of the price physics engine, put together from the stored daily bars, the last history
// replay (shared/replayGate.ts) and the Models tab's current levels. Every range and every odds figure starts
// from the last SETTLED close (the anchor), because that is exactly what the replay graded: close to close,
// with only bars up to the anchor. It does not use the moves of a session still trading. Pure, no I/O.

import { logChanges, e0Sigma, historyDistribution, historyRange, historyTouch } from "./tailBaseline";
import { regimeTrack, type RegimeTrack } from "./processControl";
import { normalRange, reflectionTouch, finishBeyond } from "./pathDensity";
import { etDate, nextTradingDay, sessionCloseMs } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { modelLevelTag, type LevelSourceLike } from "./modelLevelWords";
import { HORIZON_LABEL, endedLine, horizonsWords, levelOddsWords, pct, rangeLine, recordLine, regimeAlarmLine, replayLine, replayShort, terrainLine, touchLine, count } from "./engineWords";
import { ENGINE_RECORD_MIN } from "./engineRecord";
import {
  ENGINE_HORIZONS, ENGINE_RULES_VERSION,
  type EngineBar, type EngineHorizonView, type EngineLevelOdds, type EngineRegimeView, type EngineView, type ReplaySummary,
} from "./engineTypes";

export const ENGINE_LIMITS: string[] = [
  "In testing. The option-priced ranges above stay the main ranges until this engine beats its baseline on history.",
  "A range is a spread of where the close could be, not a direction: the middle is today's close (zero drift in log price, a stated choice).",
  "Ranges are read from what followed on past days, each divided by the swing size of its time and multiplied by today's. History mixes eras, and it cannot know about a kind of move that has not happened before.",
  "Touch odds count a level as reached when a daily high or low gets there. They start from the last settled close: while a session trades, the 1-day odds are hidden and a level today's range has already reached is marked as reached. Once a range's last close is in, its range and odds are hidden until that closing bar is stored.",
  "Neighbouring days overlap, so counts are also given as separate stretches (days divided by the horizon); every rate stands on that count.",
  "Every number in the rules is hand-set before the history test, and a change to any of them starts a new test and a new record.",
];

/** Levels the Models tab draws for each horizon (kind and price), keyed by engine horizon. */
export type LevelsByHorizon = Partial<Record<number, ReadonlyArray<{ kind: string; price: number; source?: LevelSourceLike | null }>>>;
/** Graded live rows per horizon: graded count and how many the 80% range held. */
export type RecordByHorizon = Partial<Record<number, { graded: number; in80: number }>>;

/** Stretch levels are arithmetic on the floor and ceiling, not levels of their own (shared/modelLead.ts). */
const SKIP_KINDS = new Set(["t1Up", "t2Up", "t1Down", "t2Down", "spot"]);
const MAX_LEVELS = 12;

/** The trading day h sessions after `date`. */
export function sessionsAfter(date: string, h: number): string {
  let d = date;
  for (let i = 0; i < h; i++) d = nextTradingDay(d);
  return d;
}

/** Where the history test stands on the server: the regime line and the block say so instead of guessing. */
export interface ReplayStatus { state: "not_started" | "running" | "failed" | "done"; reason: string | null }

/** Every horizon gets replayed days from this many bars: 60 closes for the first swing size, 250 past outcomes, and 63 sessions twice (the outcomes known, and the day forecast). */
export const ENGINE_MIN_BARS = 450;

function regimeView(bars: readonly EngineBar[], tr: RegimeTrack, replay: ReplaySummary | null, adaptiveHorizons: number[] | null, status: ReplayStatus): EngineRegimeView {
  const last = tr.sigma.length - 1;
  const dateOf = (i: number) => bars[i + 1]?.date ?? null;
  const sigma = last >= 0 && Number.isFinite(tr.sigma[last]) ? tr.sigma[last] : null;
  const robust = last >= 0 && Number.isFinite(tr.sigmaRobust[last]) ? tr.sigmaRobust[last] : null;
  const start = last >= 0 ? tr.baselineStart[last] : 0;
  const ev = tr.events.length ? tr.events[tr.events.length - 1] : null;
  const baselineDays = last >= 0 ? last - start + 1 : 0;
  let lastOutlier: number | null = null;
  for (let i = last; i >= Math.max(0, last - 249); i--) if (tr.outlier[i]) { lastOutlier = i; break; }
  let outl250 = 0;
  for (let i = Math.max(0, last - 249); i <= last; i++) outl250 += tr.outlier[i];
  const provisional = last >= 0 && tr.provisional[last] === 1;
  const changeDate = ev ? dateOf(ev.changeIdx) : null;
  const state: EngineRegimeView["state"] = sigma == null ? "unknown" : provisional ? "provisional" : ev && ev.changeIdx >= start ? "changed" : "steady";
  const typical = sigma != null ? pct(sigma, 2) : "not measured";
  let line: string;
  if (state === "unknown") line = "Swing size: fewer than 30 daily changes stored, so it is not measured yet.";
  else if (state === "provisional" && ev) {
    const firm = sessionsAfter(dateOf(ev.changeIdx) ?? bars[bars.length - 1].date, 30);
    line = `Swing size changed on ${fullDate(changeDate!)}: SPX's daily swings ${ev.direction} (typical day before: ${pct(ev.sigmaBefore, 2)}). ${count(baselineDays)} days measured since. Until about ${fullDate(firm)}, 30 sessions after the change, the larger of the old and the new size is used (${typical}).`;
  } else if (state === "changed" && ev) {
    line = `Swing size changed on ${fullDate(changeDate!)}: SPX's daily swings ${ev.direction} (typical day before: ${pct(ev.sigmaBefore, 2)}; since: ${typical}, ${count(baselineDays)} days).`;
  } else {
    line = `Steady: no change in the size of SPX's daily swings found in the ${count(baselineDays)} days from ${fullDate(dateOf(start) ?? "")}. Typical day: ${typical}.`;
  }
  if (adaptiveHorizons == null) {
    line += status.state === "failed" ? ` History test failed${status.reason ? ` (${status.reason})` : ""}, so no range uses this measure yet.`
      : status.state === "running" ? " The history test is running, so no range uses this measure yet."
      : " History test not run yet, so no range uses this measure yet.";
  } else if (adaptiveHorizons.length === 0) {
    line += " The ranges use the last 60 closes instead: this measure did not score better on history at any horizon.";
  } else if (adaptiveHorizons.length === ENGINE_HORIZONS.length) {
    line += " Every range uses this measure: it scored better on history at each horizon.";
  } else {
    line += ` ${horizonsWords(adaptiveHorizons).replace(/^the/, "The")} use${adaptiveHorizons.length === 1 ? "s" : ""} this measure (it scored better on history there); the others use the last 60 closes.`;
  }
  if (lastOutlier != null) line += ` Last outlier day: ${fullDate(dateOf(lastOutlier)!)}, a move of more than three typical days; ${count(outl250)} of the last ${count(Math.min(250, last + 1))} days were. An outlier day does not restart the measurement.`;
  const alarm = replay ? regimeAlarmLine(replay.regime, replay.bars) : "How the alarm works: a running total of how much bigger or smaller each day is than the baseline's typical day (allowance 0.5, line at 5: textbook values, hand-set). Its measured rate on SPX history appears after the history test runs.";
  return { state, changeDate, direction: ev ? ev.direction : null, baselineStart: dateOf(start), baselineDays, sigmaDaily: sigma, sigmaRobust: robust, lastOutlierDate: lastOutlier != null ? dateOf(lastOutlier) : null, line, alarmLine: alarm };
}

function pickLevels(price: number, levels: ReadonlyArray<{ kind: string; price: number; source?: LevelSourceLike | null }> | undefined): Array<{ kind: string; price: number; source?: LevelSourceLike | null }> {
  const out: Array<{ kind: string; price: number; source?: LevelSourceLike | null }> = [];
  for (const l of levels ?? []) {
    if (!l || SKIP_KINDS.has(l.kind) || !(Number.isFinite(l.price) && l.price > 0)) continue;
    if (Math.abs(l.price / price - 1) < 1e-4) continue;
    if (out.some((o) => Math.abs(o.price / l.price - 1) < 1e-4)) continue;
    out.push({ kind: l.kind, price: l.price, source: l.source });
  }
  return out.sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price)).slice(0, MAX_LEVELS);
}

/** Put the live answer together. `replay` null: the bars are there but the history test has not finished. */
export function buildEngineView(input: {
  bars: readonly EngineBar[];
  replay: ReplaySummary | null;
  levels: LevelsByHorizon;
  levelsNote?: string | null;
  record: RecordByHorizon;
  nowMs: number;
  /** Where the history test stands; defaults to "done" with a replay and "not_started" without. */
  replayStatus?: ReplayStatus;
  /** While the regular session trades: today's high and low so far (null when not read). */
  session?: { open: boolean; dayHigh: number | null; dayLow: number | null } | null;
}): EngineView {
  const { bars, replay, nowMs } = input;
  const status: ReplayStatus = input.replayStatus ?? (replay ? { state: "done", reason: null } : { state: "not_started", reason: null });
  const sess = input.session?.open ? input.session : null;
  const empty: EngineView = {
    state: "unavailable", reason: null, symbol: "SPX", rules: ENGINE_RULES_VERSION, readAtMs: nowMs, anchorDate: null, anchorClose: null,
    dataSpan: null, regime: null, horizons: [], terrainLine: null, replay: null, replayStatus: status, limits: ENGINE_LIMITS,
  };
  if (bars.length < ENGINE_MIN_BARS) return { ...empty, reason: `${bars.length} daily bars stored; at least ${ENGINE_MIN_BARS} are needed` };
  const last = bars.length - 1;
  const anchor = bars[last];
  const first = bars[0];
  const years = (Date.parse(`${anchor.date}T12:00:00Z`) - Date.parse(`${first.date}T12:00:00Z`)) / (365.25 * 86400_000);
  const dataSpan = { firstDate: first.date, lastDate: anchor.date, bars: bars.length, years: Math.round(years * 10) / 10, source: "schwab" as const };
  const r = logChanges(bars);
  const sigE0 = e0Sigma(bars, r);
  const tr = regimeTrack(r.subarray(1));
  const sigA = new Float64Array(bars.length).fill(NaN);
  for (let i = 0; i < tr.sigma.length; i++) sigA[i + 1] = tr.sigma[i];
  const adaptiveHorizons = replay ? replay.horizons.filter((h) => h.shown === "history_adaptive").map((h) => h.h) : null;
  const regime = regimeView(bars, tr, replay, adaptiveHorizons, status);
  if (!replay) {
    const reason = status.state === "running" ? "the history test is running; the ranges appear when it finishes"
      : status.state === "failed" ? `the history test failed${status.reason ? `: ${status.reason}` : ""}`
      : `the history test has not run yet${status.reason ? ` (${status.reason})` : ""}`;
    return { ...empty, state: "warming", reason, dataSpan, regime, anchorDate: anchor.date, anchorClose: anchor.close };
  }

  const horizons: EngineHorizonView[] = [];
  for (const h of ENGINE_HORIZONS) {
    const rp = replay.horizons.find((x) => x.h === h) ?? null;
    if (!rp) continue;
    const adaptive = rp.shown === "history_adaptive";
    const sigSeries = adaptive ? sigA : sigE0;
    const sigmaNow = sigSeries[last];
    const distShown = historyDistribution(bars, sigSeries, h);
    const distE0 = adaptive ? historyDistribution(bars, sigE0, h) : distShown;
    const target = sessionsAfter(anchor.date, h);
    const engine = historyRange(distShown, anchor.close, sigmaNow);
    const baseline = normalRange(anchor.close, sigE0[last], h);
    const method = rp.touch.shown;
    const tries = method === "history" ? rp.touch.history.tries : method === "reflection" ? rp.touch.reflection.tries : 0;
    // The target close has passed but the bars do not hold it yet (after the close, or the next morning
    // before the bar is stored): the outcome is decided, so no range and no odds are stated for it.
    const closeMs = sessionCloseMs(target);
    const ended = closeMs != null && nowMs >= closeMs;
    const endedWords = ended ? endedLine(h, target, etDate(nowMs)) : null;
    const haveRange = !!sess && sess.dayHigh != null && sess.dayLow != null;
    const levels: EngineLevelOdds[] = ended ? [] : pickLevels(anchor.close, input.levels[h]).map((l) => {
      const d = Math.log(l.price / anchor.close);
      const side: "above" | "below" = d > 0 ? "above" : "below";
      const distancePct = Math.abs(l.price / anchor.close - 1) * 100;
      const reachedToday = haveRange && l.price <= sess!.dayHigh! && l.price >= sess!.dayLow!;
      // Odds start from the last settled close. While the session trades they do not know today's path, so:
      // the 1-day odds are hidden (that day is today), a level today's range has already reached is marked,
      // and without today's high and low no odds are shown at all.
      let note: string | null = null;
      if (sess && h === 1) note = "the 1-day odds are hidden while the session trades: they start from the last close and do not know today's path.";
      else if (reachedToday) note = `already traded there today (today's range so far ${Math.round(sess!.dayLow!).toLocaleString("en-US")} to ${Math.round(sess!.dayHigh!).toLocaleString("en-US")}).`;
      else if (sess && !haveRange) note = "odds hidden while the session trades: today's high and low were not read.";
      let touch: number | null = null, finish: number | null = null;
      if (!note && method === "history") ({ touch, finish } = historyTouch(distE0, d, sigE0[last]));
      else if (!note && method === "reflection") { touch = reflectionTouch(d, sigE0[last], h); finish = finishBeyond(Math.abs(d), sigE0[last], h); }
      if (!rp.touch.finishShown) finish = null;
      const name = modelLevelTag(l.kind, l.source).toLowerCase().replace(/^./, (c) => c.toUpperCase());
      return {
        kind: l.kind, name, price: l.price, side, distancePct, touch, finish, method: note ? null : method, reachedToday,
        n: method === "history" ? distE0.n : 0, separate: method === "history" ? distE0.separate : 0, tries,
        words: levelOddsWords(name, l.price, side, distancePct, target, touch, finish, method, distE0.n, distE0.separate, h, tries, note),
      };
    });
    const rec = input.record[h] ?? { graded: 0, in80: 0 };
    const recLine = recordLine(rec.graded, rec.in80, h, ENGINE_RECORD_MIN);
    horizons.push({
      h, label: HORIZON_LABEL[h], targetDate: target, engine, baseline, sigmaDaily: sigmaNow, n: distShown.n, separate: distShown.separate,
      rangeLine: endedWords ?? rangeLine(h, target, engine, baseline, distShown.n, distShown.separate),
      levels,
      touchShown: method,
      touchLine: endedWords ?? (input.levels[h] == null && input.levelsNote ? `${touchLine(rp)} ${input.levelsNote}` : touchLine(rp)),
      replay: { passes: rp.gate.passes, verdictGiven: rp.gate.verdictGiven, line: replayLine(rp), short: replayShort(rp) },
      record: { graded: rec.graded, line: recLine },
      ended,
      endedLine: endedWords,
    });
  }
  return {
    state: "ok", reason: null, symbol: "SPX", rules: ENGINE_RULES_VERSION, readAtMs: nowMs, anchorDate: anchor.date, anchorClose: anchor.close,
    dataSpan, regime, horizons, terrainLine: terrainLine(replay.terrain), replay: { ranAtMs: replay.ranAtMs, runtimeMs: replay.runtimeMs, passRule: replay.passRule }, replayStatus: status, limits: ENGINE_LIMITS,
  };
}
