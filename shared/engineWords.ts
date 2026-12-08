// shared/engineWords.ts
//
// The sentences of the price physics engine. House rules (docs/OPERATING_FRAMEWORK.md): plain words for a
// reader who can buy a call but does not use the Greeks; dates in full; a rate never without its count;
// never buy, sell or "take"; no "will"; never who traded or why; no emojis. Pure, no I/O.

import { fullDate } from "./fullDate";
import type { FiveMarksT, HorizonReplay, RegimeReplay, TerrainReplay, TouchMethod } from "./engineTypes";

export const px = (n: number) => Math.round(n).toLocaleString("en-US");
export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export const count = (n: number) => Math.round(n).toLocaleString("en-US");

export const HORIZON_LABEL: Record<number, string> = { 1: "1 day", 5: "1 week", 21: "1 month", 63: "3 months" };
const STRETCH: Record<number, string> = { 1: "1-day", 5: "5-day", 21: "21-day", 63: "63-day" };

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

/** "History test: 80% range held 78% of 2,412 days; baseline 74%. Passing." */
export function replayLine(r: HorizonReplay): string {
  const v = r.shown === "history_adaptive" ? r.adaptive : r.engine;
  const head = `History test: the 80% range held ${pct(v.in80, 0)} of ${count(v.days)} days (${count(v.separate)} separate ${STRETCH[r.h] ?? ""} stretches); baseline ${pct(r.baseline.in80, 0)}.`;
  if (!r.gate.verdictGiven) return `${head} No verdict: ${count(v.separate)} separate stretches are too few to judge.`;
  if (r.gate.passes) return `${head} Passing.`;
  return `${head} Not passing yet: ${r.gate.reasons[0] ?? "the rule was not met"}.`;
}

export function methodWords(m: TouchMethod, n: number, separate: number, h: number): string {
  return m === "history"
    ? `how often SPX reached that distance, measured in the swing size of the time, in ${count(n)} past days (${count(separate)} separate ${STRETCH[h] ?? ""} stretches)`
    : "the mirror-path rule on a bell curve (touching is about twice as likely as closing beyond), sized from the last 60 closes";
}

export function levelOddsWords(name: string, price: number, side: "above" | "below", distancePct: number, targetDate: string, touch: number | null, finish: number | null, method: TouchMethod | null, n: number, separate: number, h: number): string {
  const where = `${name} ${px(price)} (${distancePct.toFixed(1)}% ${side})`;
  if (method == null || touch == null) return `${where}: no odds shown at this horizon.`;
  return `${where}: ${oddsWords(touch)} to trade there at least once by the close of ${fullDate(targetDate)}, and ${oddsWords(finish)} to close ${side === "above" ? "above" : "below"} it that day. From ${methodWords(method, n, separate, h)}.`;
}

export function touchLine(r: HorizonReplay | null): string {
  if (!r) return "Touch odds: the history test has not run yet.";
  const m = r.touch.shown;
  if (!m) return `Touch odds not shown: ${r.touch.why ?? "no method passed"}.`;
  const s = m === "history" ? r.touch.history : r.touch.reflection;
  const judged = s.buckets.filter((b) => b.tries >= 40);
  return `Touch odds from ${m === "history" ? "history" : "the mirror-path rule"}: on ${count(s.tries)} tries replayed, every bucket of stated odds with 40 or more tries (${judged.length} buckets) sat within two standard errors of what happened.`;
}

export function regimeAlarmLine(g: RegimeReplay, bars: number): string {
  const real = g.daysPerSignal != null ? `${count(g.signals)} signals in ${count(g.daysMonitored)} days watched (about 1 in ${count(g.daysPerSignal)})` : `no signal in ${count(g.daysMonitored)} days watched`;
  const shuf = g.shuffledDaysPerSignal != null ? `about 1 in ${count(g.shuffledDaysPerSignal)} on the same days in a shuffled order` : `none on the same days in a shuffled order`;
  return `How the alarm works: a running total of how much bigger or smaller each day is than the baseline's typical day (allowance 0.5, line at 5: textbook values, hand-set). On bell-curve data it raises a false alarm about once in 465 to 540 days (textbook and reviewer figures; measured in this build's tests). On ${count(bars)} days of SPX history: ${real}; ${shuf}.`;
}

export function terrainLine(t: TerrainReplay | null): string {
  if (!t) return "Terrain: the history test has not run yet.";
  if (!t.tested) return `Terrain (faster through thinly traded prices) not tested: ${t.why}. It stays off.`;
  if (t.etaKept > 0) return `Terrain is on with exponent ${t.etaKept}: next-day size fell where more had traded, beyond what the recent swing size explains, in both halves of history, and the 1-day range scored better with it.`;
  const s = t.slope;
  const tv = s && s.tEarly != null && s.tLate != null ? ` (t of ${s.tEarly.toFixed(1)} and ${s.tLate.toFixed(1)} in the two halves, ${count(s.nEarly)} and ${count(s.nLate)} days)` : "";
  return `Terrain is off (exponent 0): the idea that price moves faster through thinly traded prices did not pass the test on SPX history${tv}${t.why ? `: ${t.why}` : ""}. Ranges use flat terrain.`;
}

export function recordLine(graded: number, in80: number, h: number, minRows = 30): string {
  if (graded < minRows) return `Live record: ${count(graded)} graded so far; a rate is shown from ${minRows}.`;
  return `Live record: the 80% range held ${count(in80)} of ${count(graded)} graded (${count(Math.floor(graded / h))} separate ${STRETCH[h] ?? ""} stretches).`;
}
