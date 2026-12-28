// The words on and beside the Models path chart (shared/modelChartWords.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  chartPoints, chartPrice, fullDate, levelPastMove, livePriceNote, moreLevelsNote, moveBandCaption, moveName, movePeriod, oddsPlainNote,
  pathEndIs, pathEndLabel, pathLegendLine, pathName, pathsCaption, scenarioLine, touchOddsWords,
} from "../../shared/modelChartWords";
import { defineLevel } from "../../shared/levelGlossary";
import { MODEL_LEVEL_WORDS } from "../../shared/modelLevelWords";

const all = (lines: string[]) => lines.join(" ");
const clean = (s: string) => {
  assert.doesNotMatch(s, /\b(buy|sell|long|short)\b/i, s);
  assert.doesNotMatch(s, /!|sigma|SVI|risk-neutral|ATM|straddle|sqrt|0DTE/, s);
};

// 2026-12-07: this test used to pin "MAGNET PATH 7,486 / to strongest pin / 121 pts past the move" and "Bear path runs
// to the downside target". The paths now end at the move, so a path's words are about that price and its odds.
test("a path's end says its value, that it is the edge of the move, and the odds of that same price", () => {
  // Read live 2026-12-07: price 7,249, priced move 51 points; odds 16 / 68 / 16.
  const live = { move: 51, moveSource: "0dte-straddle" as const, horizon: "daily" as const, bullEnd: 7300, bearEnd: 7198, oddsSource: "risk-neutral-implied" as const };
  const bull = { ...live, kind: "bull" as const, target: 7300, pct: 16 };
  const base = { ...live, kind: "base" as const, target: 7249, pct: 68 };
  const bear = { ...live, kind: "bear" as const, target: 7198, pct: 16 };
  assert.deepEqual(pathEndLabel(bull), { head: "UPPER PATH 7,300", aim: "top of the move", aim2: null });
  // Review, 2026-12-07: "holds at the price" read as a forecast that the price holds. The line is drawn flat.
  assert.deepEqual(pathEndLabel(base), { head: "BASE PATH 7,249", aim: "drawn flat", aim2: "at the price now" });
  assert.equal(pathEndIs("base", "0dte-straddle"), "drawn flat at the price now");
  assert.deepEqual(pathEndLabel(bear), { head: "LOWER PATH 7,198", aim: "bottom of the move", aim2: null });
  assert.equal(pathLegendLine(bull), "Upper path ends at 7,300: the price plus the session's priced move of 51 points. Option prices imply 16% odds of a close at or above it. Not a forecast.");
  assert.equal(pathLegendLine(base), "Base path is drawn flat at the price now, 7,249. Option prices imply 68% odds of a close between 7,198 and 7,300. Not a forecast.");
  assert.equal(pathLegendLine(bear), "Lower path ends at 7,198: the price minus the session's priced move of 51 points. Option prices imply 16% odds of a close at or below it. Not a forecast.");
  // A move that is an estimate from the fear gauge says so, on the label and in the sentence; hand-set odds say they are hand-set.
  const est = { kind: "bull" as const, target: 7317, move: 68, moveSource: "vix-scaled" as const, horizon: "weekly" as const, pct: 30, oddsSource: "hand-set-heuristic" as const };
  assert.equal(pathEndIs("bull", "vix-scaled"), "estimated top");
  assert.equal(pathEndIs("bear", "fixed-fallback"), "assumed bottom");
  assert.equal(pathLegendLine(est), "Upper path ends at 7,317: the price plus this week's estimated move of 68 points (a fallback from the VIX, the fear gauge, not option prices). Hand-set odds of a close at or above it: 30%. Not read from option prices.");
  assert.match(pathLegendLine({ ...est, moveSource: "fixed-fallback" }), /assumed move of 68 points \(a fixed 1% stand-in: the VIX and option prices are both missing\)/);
  assert.equal(pathLegendLine({ kind: "bull", target: 7434 }), "Upper path ends at 7,434.", "no move and no odds known: nothing is claimed about either");
  assert.equal(pathName("base"), "BASE PATH");
  assert.equal(levelPastMove(48.6), "49 pts past the move");
  assert.equal(levelPastMove(0.4), null);
  assert.equal(levelPastMove(null), null);
  for (const s of [pathLegendLine(bull), pathLegendLine(base), pathLegendLine(bear), pathLegendLine(est)]) { clean(s); assert.doesNotMatch(s, /\bwill\b|magnet/i, s); }
});

test("re-review of PR #344: a path's odds are dated to the expiry they are for when it is not the chart's last date", () => {
  const live = { move: 51, moveSource: "implied-atm" as const, horizon: "quarterly" as const, bullEnd: 7300, bearEnd: 7198, oddsSource: "risk-neutral-implied" as const, oddsDate: "2026-12-09" };
  assert.equal(pathLegendLine({ ...live, kind: "bull", target: 7300, pct: 39 }), "Upper path ends at 7,300: the price plus this quarter's priced move of 51 points. Option prices imply 39% odds of a close at or above it on Wed 12/9 (the expiry those prices are for). Not a forecast.");
  assert.match(pathLegendLine({ ...live, kind: "bear", target: 7198, pct: 27 }), /odds of a close at or below it on Wed 12\/9 \(the expiry those prices are for\)\. Not a forecast\.$/);
  assert.match(pathLegendLine({ ...live, kind: "base", target: 7249, pct: 34 }), /odds of a close between 7,198 and 7,300 on Wed 12\/9 \(the expiry those prices are for\)\. Not a forecast\.$/);
  assert.match(pathLegendLine({ ...live, kind: "base", target: 7249, pct: 34, bullEnd: null }), /a close between the other two ends on Wed 12\/9 \(the expiry those prices are for\)/);
  // No date, or hand-set odds: no expiry is named.
  assert.doesNotMatch(pathLegendLine({ ...live, oddsDate: null, kind: "bull", target: 7300, pct: 39 }), /expiry/);
  assert.doesNotMatch(pathLegendLine({ ...live, oddsSource: "hand-set-heuristic", kind: "bull", target: 7300, pct: 39 }), /expiry|12\/9/);
  // The end label carries no odds, so it is unchanged by the date.
  assert.deepEqual(pathEndLabel({ ...live, kind: "bull", target: 7300, pct: 39 }), pathEndLabel({ ...live, oddsDate: null, kind: "bull", target: 7300, pct: 39 }));
  clean(pathLegendLine({ ...live, kind: "bull", target: 7300, pct: 39 }));
  // The chart passes the date through to both.
  const chart = readFileSync(new URL("../../client/src/components/models/ModelPathChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /pct: odds \? odds\[p\.kind\] : null, oddsSource, oddsDate \}/);
});

test("a scenario line names the path's end, the odds of that price, and the marked levels past it", () => {
  const live = { spot: 7249, move: 51, moveSource: "0dte-straddle" as const, horizon: "daily" as const, bullEnd: 7300, bearEnd: 7198, oddsSource: "risk-neutral-implied" as const };
  assert.equal(
    scenarioLine({ ...live, kind: "bull", target: 7300, pct: 16, pTouch: 0.32, past: [{ name: "CEILING", price: 7330 }, { name: "ABOVE CEILING", price: 7348 }] }),
    "UPPER path · ends at 7,300, the top of the session's priced move (51 points above the price) · a close at or above it: 16% (what option prices imply, not a forecast) · touches it at some point: about 32% (roughly twice the close odds; a rule of thumb that holds only when option prices are centred on the price) · marked levels past it: ceiling 7,330 (30 pts past the move), above ceiling 7,348 (48 pts past the move)");
  assert.equal(scenarioLine({ ...live, kind: "base", target: 7249, pct: 68 }), "BASE path · drawn flat at the price now, 7,249 · a close between 7,198 and 7,300: 68% (what option prices imply, not a forecast)");
  assert.equal(
    scenarioLine({ ...live, kind: "bear", target: 7198, pct: 16, touchWithheld: "option prices lean to one side of the current price", past: [{ name: "FLOOR", price: 7161 }] }),
    "LOWER path · ends at 7,198, the bottom of the session's priced move (51 points below the price) · a close at or below it: 16% (what option prices imply, not a forecast) · touch odds not stated: option prices lean to one side of the current price · marked levels past it: floor 7,161 (37 pts past the move)");
  const hand = scenarioLine({ ...live, kind: "bull", target: 7300, pct: 30, oddsSource: "hand-set-heuristic", moveSource: "vix-scaled", pTouch: 0.5 });
  assert.equal(hand, "UPPER path · ends at 7,300, the top of the session's estimated move (51 points above the price) · a close at or above it: 30% (hand-set, not read from option prices)");
  for (const s of [hand]) { clean(s); assert.doesNotMatch(s, /\bwill\b|→|clears|breaks|holds at/); }
  // The touch figure is twice the percent printed beside it, never the server's unrounded figure: 16% never sits beside 31% or 33%.
  assert.match(scenarioLine({ ...live, kind: "bull", target: 7300, pct: 16, pTouch: 0.3349 }), /a close at or above it: 16% \(what option prices imply, not a forecast\) · touches it at some point: about 32% \(roughly twice the close odds;/);
  assert.equal(touchOddsWords(16), "touches it at some point: about 32% (roughly twice the close odds; a rule of thumb that holds only when option prices are centred on the price)");
  assert.match(touchOddsWords(60) ?? "", /about 100%/);
  assert.equal(touchOddsWords(null), null);
  assert.doesNotMatch(scenarioLine({ ...live, kind: "bull", target: 7300, pct: 16, pTouch: null }), /touches/, "the server did not state it: no figure");
});

test("when the price line is a newer read than the model's price, the chart says which is which and when", () => {
  const at = (h: number, m: number) => Date.UTC(2026, 11, 7, h + 5, m);
  assert.equal(livePriceNote(7246.2, 7240.1, at(13, 56), at(13, 54)),
    "The price line is 7,246, read at 1:56 PM ET. The paths and the shaded band start from 7,240, the price when the model was last built at 1:54 PM ET. Distances beside the levels are from the price line.");
  assert.equal(livePriceNote(7240.3, 7240.1, at(13, 56), at(13, 54)), null, "the same printed price: nothing to explain");
  assert.equal(livePriceNote(null, 7240.1), null);
  assert.match(livePriceNote(7246.2, 7240.1) ?? "", /^The price line is 7,246, read after the model was built\. The paths and the shaded band start from 7,240, the price when the model was last built\. /);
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
  // 2026-12-07: no path is drawn from level to level and none runs faint past the move.
  assert.equal(pathsCaption("vix-scaled"), "Each path ends at the price its odds are for: one estimated move above the price, the price itself, one estimated move below. Between now and its end, a path is a straight line: drawn, not estimated. A level is a marker in the model, not a forecast and not a path end.");
  assert.match(pathsCaption(null), /one priced move above the price/);
  assert.doesNotMatch(pathsCaption(null), /a target|Faint|level to level/, "a level is not called something to aim at");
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
  assert.match(t, /Upper is a close at or above 7,365\. Lower is a close at or below 7,229\. Base is anything in between\./);
  assert.match(t, /Each path on the chart ends at the price its odds are for: the upper and lower paths at those two prices, the base path at the current price\./);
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
