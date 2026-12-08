// shared/engineWords.ts
//
// The sentences of the price physics engine. House rules (docs/OPERATING_FRAMEWORK.md): plain words for a
// reader who can buy a call but does not use the Greeks; dates in full; a rate never without its count;
// never buy, sell or "take"; no "will"; never who traded or why; no emojis; a number that was not measured
// is said in words, never printed as NaN. Pure, no I/O.

import { fullDate } from "./fullDate";
import type { FiveMarksT, HorizonReplay, RegimeReplay, TerrainReplay, TouchMethod } from "./engineTypes";

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
export const px = (n: number) => (fin(n) ? Math.round(n).toLocaleString("en-US") : "not measured");
export const pct = (x: number, d = 1) => (fin(x) ? `${(x * 100).toFixed(d)}%` : "not measured");
export const count = (n: number) => (fin(n) ? Math.round(n).toLocaleString("en-US") : "0");

export const HORIZON_LABEL: Record<number, string> = { 1: "1 day", 5: "1 week", 21: "1 month", 63: "3 months" };
const STRETCH: Record<number, string> = { 1: "1-day", 5: "5-day", 21: "21-day", 63: "63-day" };

/**
 * The full-procedure false-alarm rate on simulated bell-curve days, as measured in this build's tests
 * (tests/quant/physics-engine.test.ts; the reviewer measured 1 in 415 to 437 on eight seeds). Lower than the
 * textbook 465 because the baseline is itself estimated from the data.
 */
export const ALARM_FALSE_RATE_WORDS = "about once in 415 to 440 days";

/** Odds as "about N in 100"; under 5 in 100 is "under 1 in 20" and over 95 "over 19 in 20" (spec 3.6: far levels rest on the tails). */
export function oddsWords(p: number | null | undefined): string {
  if (p == null || !Number.isFinite(p)) return "not stated";
  if (p < 0.05) return "under 1 in 20";
  if (p > 0.95) return "over 19 in 20";
  return `about ${Math.round(p * 100)} in 100`;
}

export function rangeLine(h: number, targetDate: string, m: FiveMarksT, base: FiveMarksT, n: number, separate: number): string {
  return `By the close of ${fullDate(targetDate)} (${HORIZON_LABEL[h] ?? `${h} sessions`}): ${px(m.q10)} to ${px(m.q90)} (middle 80%), middle half ${px(m.q25)} to ${px(m.q75)}. ` +
    `The bell-curve range from the last 60 closes is ${px(base.q10)} to ${px(base.q90)}. ` +
    `Read from ${count(n)} past days (${count(separate)} separate ${STRETCH[h] ?? `${h}-session`} stretches), each scaled to today's swing size.`;
}

/** The short form for a row: "passing on 2,197 days", "not passing yet on 2,205 days", "no verdict (33 stretches)". */
export function replayShort(r: HorizonReplay): string {
  const v = r.shown === "history_adaptive" ? r.adaptive : r.engine;
  if (!v.days) return "not replayed yet";
  if (!r.gate.verdictGiven) return `no verdict (${count(v.separate)} separate stretches)`;
  return `${r.gate.passes ? "passing" : "not passing yet"} on ${count(v.days)} days`;
}

/** "History test: 80% range held 78% of 2,412 days; baseline 74%. Passing." */
export function replayLine(r: HorizonReplay): string {
  const v = r.shown === "history_adaptive" ? r.adaptive : r.engine;
  if (!v.days) return `History test: no day of history could be replayed at ${HORIZON_LABEL[r.h] ?? `${r.h} sessions`} yet (too few stored bars).`;
  const head = `History test: the 80% range held ${pct(v.in80, 0)} of ${count(v.days)} days (${count(v.separate)} separate ${STRETCH[r.h] ?? ""} stretches); baseline ${pct(r.baseline.in80, 0)}.`;
  if (!r.gate.verdictGiven) return `${head} No verdict: ${r.gate.reasons[0] ?? "too few separate stretches to judge"}.`;
  if (r.gate.passes) return `${head} Passing.`;
  return `${head} Not passing yet: ${r.gate.reasons[0] ?? "the rule was not met"}.`;
}

export function methodWords(m: TouchMethod, n: number, separate: number, h: number, tries: number): string {
  return m === "history"
    ? `how often SPX reached that distance, measured in the swing size of the time, in ${count(n)} past days (${count(separate)} separate ${STRETCH[h] ?? ""} stretches); checked on ${count(tries)} replayed tries`
    : `the mirror-path rule on a bell curve (touching is about twice as likely as closing beyond), sized from the last 60 closes; checked on ${count(tries)} replayed tries`;
}

export function levelOddsWords(name: string, price: number, side: "above" | "below", distancePct: number, targetDate: string, touch: number | null, finish: number | null, method: TouchMethod | null, n: number, separate: number, h: number, tries: number, note?: string | null): string {
  const where = `${name} ${px(price)} (${distancePct.toFixed(1)}% ${side} the last close)`;
  if (note) return `${where}: ${note}`;
  if (method == null || touch == null) return `${where}: no odds shown at this horizon.`;
  const fin_ = finish != null ? `, and ${oddsWords(finish)} to close ${side === "above" ? "above" : "below"} it that day` : "";
  return `${where}: ${oddsWords(touch)} to trade there at least once by the close of ${fullDate(targetDate)}${fin_}. From ${methodWords(method, n, separate, h, tries)}.`;
}

export function touchLine(r: HorizonReplay | null): string {
  if (!r) return "Touch odds: the history test has not run yet.";
  const m = r.touch.shown;
  if (!m) return `Touch odds not shown: ${r.touch.why ?? "no method passed"}.`;
  const s = m === "history" ? r.touch.history : r.touch.reflection;
  const judged = s.buckets.filter((b) => b.tries >= 40);
  const fin_ = r.touch.finishShown ? " Its odds of closing beyond a level passed the same check." : " Its odds of closing beyond a level did not pass the same check, so they are not shown.";
  return `Touch odds from ${m === "history" ? "history" : "the mirror-path rule"}: on ${count(s.tries)} tries replayed, every bucket of stated odds with 40 or more tries (${judged.length} buckets) sat within two standard errors of what happened.${fin_}`;
}

export function regimeAlarmLine(g: RegimeReplay, bars: number): string {
  const real = g.daysPerSignal != null ? `${count(g.signals)} signals in ${count(g.daysMonitored)} days watched (about 1 in ${count(g.daysPerSignal)})` : `no signal in ${count(g.daysMonitored)} days watched`;
  const shuf = g.shuffledDaysPerSignal != null ? `about 1 in ${count(g.shuffledDaysPerSignal)} on the same days in a shuffled order` : `none on the same days in a shuffled order`;
  return `How the alarm works: a running total of how much bigger or smaller each day is than the baseline's typical day (allowance 0.5, line at 5: textbook values, hand-set). On simulated bell-curve days, with the baseline measured as here, it raises a false alarm ${ALARM_FALSE_RATE_WORDS}. On ${count(bars)} days of SPX history: ${real}; ${shuf}.`;
}

export function terrainLine(t: TerrainReplay | null): string {
  if (!t) return "Terrain: the history test has not run yet.";
  if (!t.tested) return `Terrain (faster through thinly traded prices) not tested: ${t.why}. It stays off.`;
  const s = t.slope;
  const tv = s && s.tEarly != null && s.tLate != null ? ` (t of ${s.tEarly.toFixed(1)} and ${s.tLate.toFixed(1)} in the two halves, ${count(s.nEarly)} and ${count(s.nLate)} days)` : "";
  // v1 never applies the terrain, so no sentence may say it is on.
  if (t.passedNotApplied) return `Terrain is off: the idea that price moves faster through thinly traded prices passed both tests on SPX history${tv}, but applying it needs a solver this first build does not have. Ranges use flat terrain.`;
  return `Terrain is off (exponent 0): the idea that price moves faster through thinly traded prices did not pass the test on SPX history${tv}${t.why ? `: ${t.why}` : ""}. Ranges use flat terrain.`;
}

export function recordLine(graded: number, in80: number, h: number, minRows = 30): string {
  if (graded < minRows) return `Live record: ${count(graded)} graded so far; a rate is shown from ${minRows}.`;
  return `Live record: the 80% range held ${count(in80)} of ${count(graded)} graded (${count(Math.floor(graded / h))} separate ${STRETCH[h] ?? ""} stretches).`;
}

/**
 * A horizon whose target close has passed before its bar is stored: "Today's close is in; the next 1-day range
 * appears once the closing bar is stored." On a later day it names the date instead of "today".
 */
export function endedLine(h: number, targetDate: string, todayEt: string): string {
  const adj: Record<number, string> = { 1: "1-day", 5: "1-week", 21: "1-month", 63: "3-month" };
  const head = targetDate === todayEt ? "Today's close is in" : `The close of ${fullDate(targetDate)} is in`;
  return `${head}; the next ${adj[h] ?? `${h}-session`} range appears once the closing bar is stored.`;
}

/** Which horizons use the alarm's swing size, in words: "the 1-day and 1-week ranges". */
export function horizonsWords(hs: readonly number[]): string {
  const adj: Record<number, string> = { 1: "1-day", 5: "1-week", 21: "1-month", 63: "3-month" };
  const names = hs.map((h) => adj[h] ?? `${h}-session`);
  const list = names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `the ${list} range${names.length === 1 ? "" : "s"}`;
}
