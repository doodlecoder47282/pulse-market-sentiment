// The words on and beside the Models path chart (shared/modelChartWords.ts).
import test from "node:test";
import assert from "node:assert/strict";
import {
  chartPoints, chartPrice, fullDate, moreLevelsNote, moveBandCaption, moveName, movePeriod, oddsPlainNote,
  pathEndLabel, pathLegendLine, pathName, pathsCaption,
} from "../../shared/modelChartWords";
import { defineLevel } from "../../shared/levelGlossary";
import { MODEL_LEVEL_WORDS } from "../../shared/modelLevelWords";

const all = (lines: string[]) => lines.join(" ");
const clean = (s: string) => {
  assert.doesNotMatch(s, /\b(buy|sell|long|short)\b/i, s);
  assert.doesNotMatch(s, /!|sigma|SVI|risk-neutral|ATM|straddle|sqrt|0DTE/, s);
};

test("a path's end says its value, the level it is, and how far past the move it runs", () => {
  const magnet = { kind: "base" as const, target: 7486, aimKind: "dominantMag", baseOutside: true, outsideBy: 121, move: 68, moveSource: "vix-scaled" as const, horizon: "daily" as const };
  assert.deepEqual(pathEndLabel(magnet), { head: "MAGNET PATH 7,486", aim: "to strongest pin", outside: "121 pts past the move" });
  assert.equal(pathLegendLine(magnet), "Magnet path runs to the strongest pin, 7,486. That is 121 points past the session's estimated move of 68 either way. It ends outside the bull and bear ends, so the middle odds are not about this line.");
  const bear = { kind: "bear" as const, target: 7250, aimKind: "downsidePivot", outsideBy: 0, move: 68, moveSource: "0dte-straddle" as const, horizon: "daily" as const };
  assert.deepEqual(pathEndLabel(bear), { head: "BEAR PATH 7,250", aim: "to downside target", outside: null });
  assert.equal(pathLegendLine(bear), "Bear path runs to the downside target, 7,250. Inside the session's priced move of 68 either way.");
  const capped = { kind: "bear" as const, target: 7078.09, aimKind: null, outsideBy: 150.9, move: 68, moveSource: "implied-atm" as const, horizon: "weekly" as const };
  assert.equal(pathEndLabel(capped).aim, "no level behind it");
  assert.equal(pathLegendLine(capped), "Bear path runs to 7,078. No level sits behind that number: it is a set distance from the price. That is 151 points past this week's priced move of 68 either way.");
  assert.equal(pathLegendLine({ kind: "bull", target: 7434, aimKind: "upsidePivot", outsideBy: null }), "Bull path runs to the upside target, 7,434.", "no move known: nothing is claimed about it");
  assert.equal(pathName("base"), "BASE PATH");
  for (const s of [pathLegendLine(magnet), pathLegendLine(bear), pathLegendLine(capped)]) clean(s);
});

test("the band is called what it is: priced, estimated or assumed", () => {
  assert.equal(moveName("0dte-straddle"), "priced move");
  assert.equal(moveName("implied-atm"), "priced move");
  assert.equal(moveName("vix-scaled"), "estimated move");
  assert.equal(moveName("fixed-fallback"), "assumed move");
  assert.equal(movePeriod("daily"), "the session's");
  assert.equal(movePeriod("quarterly"), "this quarter's");
  assert.equal(moveBandCaption(68.2, "0dte-straddle", "daily"), "Shaded band: the session's priced move, 68 points either way.");
  assert.equal(moveBandCaption(68.2, "vix-scaled", "daily"), "Shaded band: the session's estimated move, 68 points either way. Option prices for it are not in, so it is a fallback from the VIX (the fear gauge).");
  assert.match(moveBandCaption(6.8, "fixed-fallback", "weekly") ?? "", /this week's assumed move, 6\.8 points either way\. The VIX and option prices are both missing/);
  assert.equal(moveBandCaption(null, "vix-scaled", "daily"), null);
  assert.equal(pathsCaption(true, "vix-scaled"), "Each path is drawn from level to level. A level is a marker in the model, not a forecast. Between now and its end, a path's shape is drawn, not estimated. Solid holds inside the estimated move. Faint runs past it.");
  assert.equal(pathsCaption(false, null), "Each path is drawn from level to level. A level is a marker in the model, not a forecast. Between now and its end, a path's shape is drawn, not estimated.");
  assert.doesNotMatch(pathsCaption(true, null), /a target/, "a level is not called something to aim at");
  assert.equal(moreLevelsNote(5), "5 more levels in the list below.");
  assert.equal(moreLevelsNote(1), "1 more level in the list below.");
  assert.equal(moreLevelsNote(0), null);
  assert.equal(chartPrice(7486.4), "7,486");
  assert.equal(chartPrice(612.4), "612.40");
  assert.equal(chartPoints(-6.84), "6.8");
  assert.equal(fullDate("2026-12-07"), "Monday, December 7, 2026");
  assert.equal(fullDate("soon"), "soon");
});

test("the odds note keeps every fact of the technical one, in plain words", () => {
  // The owner's screenshot: odds from option prices, the size of the move from the VIX fallback.
  const tech = ["Risk-neutral (options-implied) probability of the graded events: close >= bull target, close <= bear target, else base (SVI-smoothed distribution of this horizon's expiry). Not a real-world forecast.",
    "fallback: VIX-implied ATM vol x sqrt(1/252) x 0.55 (hand-set residual-session factor); no same-day straddle"];
  const n = oddsPlainNote({ source: "risk-neutral-implied", targets: { bull: 7365.2, bear: 7228.8 }, move: { oneSigma: 68.2, source: "vix-scaled", horizon: "daily", note: tech[1] }, technical: tech });
  const t = all(n.lines);
  assert.match(t, /what option prices imply\. They are not a forecast\./);
  assert.match(t, /Bull is a close at or above 7,365\. Bear is a close at or below 7,229\. Base is anything in between\./);
  assert.match(t, /smooth curve fitted to the option prices for this view's expiry/);
  assert.match(t, /Same-day option prices are not available right now, so that size is a fallback: the VIX \(the fear gauge\) scaled to one day, times 0\.55\./);
  assert.match(t, /The 0\.55 is a hand-set figure/);
  assert.match(t, /68 points either way/);
  clean(t);
  assert.equal(n.technical, tech.join(" · "), "the technical note is kept whole behind the tap");

  const hand = all(oddsPlainNote({ source: "hand-set-heuristic", targets: { bull: 7365, bear: 7229 }, move: { oneSigma: 68, source: "0dte-straddle", horizon: "daily" } }).lines);
  assert.match(hand, /hand-set split\. They are not read from option prices and not checked against results\./);
  assert.match(hand, /what the at-the-money call and put for this session cost together/);
  assert.doesNotMatch(hand, /0\.55|smooth curve/);
  clean(hand);

  const week = all(oddsPlainNote({ source: "risk-neutral-implied", move: { oneSigma: 140, source: "implied-atm", horizon: "weekly", expiry: "2026-12-11" } }).lines);
  assert.match(week, /comes from the same option prices, for the expiry on Friday, December 11, 2026\./);
  const weekFallback = all(oddsPlainNote({ source: "hand-set-heuristic", move: { oneSigma: 140, source: "vix-scaled", horizon: "weekly", note: "fallback: VIX9D-implied ATM vol x sqrt(7/365); no accepted implied distribution for the weekly expiry" } }).lines);
  assert.match(weekFallback, /No usable option-price curve for this expiry right now, so that size is a fallback: the 9-day VIX \(the fear gauge\)/);
  assert.doesNotMatch(weekFallback, /0\.55|0\.85/);
  const quarter = all(oddsPlainNote({ source: "hand-set-heuristic", move: { oneSigma: 500, source: "vix-scaled", horizon: "quarterly", note: "fallback: VIX-implied ATM vol x sqrt(63/252) x 0.85 (hand-set mean-reversion damp); no accepted implied distribution for the quarterly expiry" } }).lines);
  assert.match(quarter, /times 0\.85\. The 0\.85 is a hand-set figure\. It is not measured\./);
  const fixed = all(oddsPlainNote({ source: "hand-set-heuristic", move: { oneSigma: 40, source: "fixed-fallback", horizon: "daily", note: "fallback: fixed 1% x 0.55 (VIX and same-day straddle unavailable)" } }).lines);
  assert.match(fixed, /The VIX and option prices are both unavailable, so that size is a fixed 1% a day, times 0\.55\. The 0\.55 is a hand-set figure/);
  assert.equal(oddsPlainNote({}).technical, "");
});

test("FASTER ABOVE says what it counts, and that it can sit under the turning point", () => {
  const w = MODEL_LEVEL_WORDS.negGammaEntry;
  assert.equal(w.tag, "FASTER ABOVE");
  assert.match(w.means, /Counting up from the current price, the first strike where the positioning tips to the kind that adds to moves\./);
  assert.doesNotMatch(w.means, /stops calming/, "it does not claim the positioning was calming below it");
  const d = defineLevel("FASTER ABOVE");
  assert.ok(d);
  assert.match(d!.from, /running total drops below zero\. It is a separate count from the turning point/);
});
