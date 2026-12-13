// shared/gamePlanFixture.ts
//
// Fixed examples for the demo edition and CI (never served outside the demo edition): the Game plan in each state,
// and a sample scorecard graded by the real rules on made-up bars. The numbers echo the plan the owner pasted on
// December 13, 2026 so the two cards read side by side; every figure here is sample data, labelled so.

import { cdfGrid } from "./modelFractal";
import { etWallToEpochMs } from "./exchangeCalendar";
import { buildGamePlan, type GamePlan, type GamePlanInputs, type PlanLevelIn } from "./gamePlan";
import type { PlanView } from "./gamePlanRules";
import { gradePlan, outcomeOf, specOfOurPlan, specOfOutsidePlan, type PlanSpec, type WindowBar } from "./planGrading";
import { parseOutsidePlan } from "./planParser";
import { buildScorecard, type ScoreWindowIn, type ScorecardView } from "./planScorecard";

/** The owner's example, verbatim (December 13, 2026, 1:29 AM ET). Data only. */
export const SPECTR_EXAMPLE = `SPECTR SPX WEEKLY GAME PLAN · DEC 14–18
Friday close 7,066 · VIX 23.25
Bias: higher into Friday. Low most likely Monday near 7,023, high most likely Friday near 7,212.
Hold: 7,023
Target: 7,212
Weekly close: 7,187 if 7,023 holds, 6,883 if it doesn't
Breakout: weekly close above 7,195 opens 7,272
Breakdown: daily close below 6,883 opens 6,821
Upside: 7,098 → 7,128 → 7,171 → 7,212 → 7,238 → 7,272 → 7,300
Downside: 7,000 → 6,975 → 6,883 → 6,857 → 6,821 → 6,775 → 6,752
Expected range: 6,950–7,203 (50% odds) · 6,848–7,291 (25% odds)
Friday opex: put wall 7,000 · call wall 7,400 · max pain 7,350
Dealers are short this week. Hedging flows can speed up moves both ways, so respect the hold line.`;

export const GAME_PLAN_FIXTURE_STATES = ["ok", "partial", "last_session", "closed", "stale", "not_read"] as const;
export type GamePlanFixtureState = (typeof GAME_PLAN_FIXTURE_STATES)[number];

/** Standard normal CDF (Abramowitz and Stegun 7.1.26), for the sample distribution only. */
function normCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

const SPOT = 7066;
const EM: Record<PlanView, number> = { daily: 58, weekly: 127, monthly: 215, quarterly: 390 };
const END: Record<PlanView, string> = { daily: "2026-12-14", weekly: "2026-12-18", monthly: "2027-01-15", quarterly: "2027-03-19" };

/** The sample's inputs for one view at one instant. */
export function fixtureInputs(view: PlanView, nowMs: number): GamePlanInputs {
  const em = EM[view];
  const levels: PlanLevelIn[] = [
    { kind: "zeroGamma", price: 7023 }, { kind: "callWall", price: 7195 }, { kind: "putWall", price: 6883 },
    { kind: "dominantMag", price: 7100 }, { kind: "extremeVac", price: 6975 }, { kind: "upperVomma", price: 7300 }, { kind: "lowerVomma", price: 6752 },
    { kind: "t1Up", price: 7190 }, { kind: "spot", price: SPOT },
  ];
  const per = view === "daily" ? "day" : view === "weekly" ? "week" : "month";
  const fractal: PlanLevelIn[] = [
    { kind: `pivot:${per}:p`, price: 7098 }, { kind: `pivot:${per}:r1`, price: 7128 }, { kind: `pivot:${per}:s1`, price: 7000 },
    { kind: `pivot:${per}:r2`, price: 7171 }, { kind: `pivot:${per}:s2`, price: 6857 },
    { kind: per === "day" ? "recent:pdh" : per === "week" ? "recent:pwh" : "recent:pmh", price: 7212 },
    { kind: per === "day" ? "recent:pdl" : per === "week" ? "recent:pwl" : "recent:pml", price: 6821 },
    { kind: "area:0", price: 7246, band: { low: 7238, high: 7254 } }, { kind: "area:1", price: 6775, band: { low: 6768, high: 6782 } },
  ];
  const points = cdfGrid((k) => normCdf((k - SPOT) / em), SPOT, em, [SPOT + em, SPOT - em]);
  return {
    view, nowMs,
    model: {
      spot: SPOT, asOfMs: nowMs - 4 * 60_000, targetIso: END[view], session: "live", stale: false, chainStale: false, chainLastSession: false, chainAsOfMs: nowMs - 4 * 60_000,
      levels, vix: 23.25, pricedMove: { hi: SPOT + em, lo: SPOT - em, oneSigma: em, source: view === "daily" ? "0dte-straddle" : "implied-atm", expiry: END[view] },
      cdf: { expiry: END[view], points }, oddsSource: "risk-neutral-implied", levelsFrom: view === "daily" || view === "weekly" ? "the Signals map (sample)" : "the model's own count over the view's expiries (sample)",
    },
    modelReason: null,
    priorClose: { price: SPOT, date: "2026-12-11" },
    fractal: { levels: fractal, notes: [], reason: null },
    record: view === "daily" ? { state: "ok", reason: null, turningPoint: { touches: 12, held: 7, broke: 4 } } : { state: "none", reason: "the option-level record grades the 0DTE morning map only (sample)", turningPoint: null },
    heat: { state: "ok", reason: null, expiry: END[view], callWall: 7400, putWall: 7000, sign: -1, readAtMs: nowMs - 3 * 60_000, stale: false, lastSession: false },
    maxPain: { state: "ok", reason: null, expiry: END[view], value: 7350, readAtMs: nowMs - 3 * 60_000 },
    timing: view === "weekly" ? { show: false, face: null, detail: "Day-of-week timing: sample edition, not run on real prices (the live result is in the personal edition's Details)." } : null,
  };
}

/** The fixed example of one state. "ok" is read on Monday, December 14, 2026 at 10:30 AM ET; the closed states on the Sunday before, 1:29 AM ET. */
export function gamePlanFixture(view: PlanView, state: GamePlanFixtureState, _nowMs: number = Date.now()): GamePlan {
  const open = etWallToEpochMs("2026-12-14", 10 * 60 + 30);
  const sunday = etWallToEpochMs("2026-12-13", 60 + 29);
  const now = state === "ok" || state === "partial" || state === "stale" ? open : sunday;
  const i = fixtureInputs(view, now);
  const m = i.model!;
  switch (state) {
    case "partial":
      i.heat = { ...i.heat, state: "not_read", reason: "the Schwab chain for that expiry answered 502 (sample)", callWall: null, putWall: null, sign: null, readAtMs: null };
      i.maxPain = { ...i.maxPain, state: "not_read", reason: "Outlook's read failed (sample)", value: null, readAtMs: null };
      break;
    case "last_session": m.chainLastSession = true; m.asOfMs = etWallToEpochMs("2026-12-11", 16 * 60 + 15); i.heat.lastSession = true; i.heat.readAtMs = m.asOfMs; i.maxPain.readAtMs = m.asOfMs; break;
    case "closed": m.session = "last-close"; m.asOfMs = etWallToEpochMs("2026-12-11", 16 * 60 + 20); i.heat.readAtMs = m.asOfMs; i.maxPain.readAtMs = m.asOfMs; break;
    case "stale": m.stale = true; m.asOfMs = now - 52 * 60_000; i.heat = { ...i.heat, state: "not_read", reason: "the chain read failed (sample)", callWall: null, putWall: null, sign: null, readAtMs: null }; break;
    case "not_read": i.model = null; i.modelReason = "Schwab chain unavailable: not connected (sample)"; break;
    default: break;
  }
  return buildGamePlan(i);
}

// ── The sample scorecard ────────────────────────────────────────────────────

const shiftIso = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Made-up sessions for one past window: a walk from `start` with a set high, low and close. */
function sampleBars(dates: string[], start: number, path: number[]): WindowBar[] {
  let prev = start;
  return dates.map((d, i) => {
    const close = path[i];
    const open = prev + (i === 0 ? 4 : -3);
    const bar = { date: d, open, high: Math.max(open, close) + 18 + (i % 2) * 9, low: Math.min(open, close) - 16 - ((i + 1) % 2) * 7, close };
    prev = close;
    return bar;
  });
}

/** A sample scorecard for the view: four past windows graded by the real rules, and this window pending. Sample data. */
export function scorecardFixture(view: PlanView, nowMs: number): ScorecardView {
  const ours0 = gamePlanFixture(view, "ok");
  const his = parseOutsidePlan(SPECTR_EXAMPLE, etWallToEpochMs("2026-12-13", 89));
  const windows: ScoreWindowIn[] = [];
  const paths = [[7010, 7035, 6990, 7040, 7061], [7080, 7102, 7131, 7118, 7150], [7140, 7090, 7055, 7012, 6995], [7005, 7038, 7071, 7049, 7066]];
  const shift = [-260, -150, 95, 0];
  for (let w = 0; w < 4; w++) {
    const mon = shiftIso("2026-11-16", w * 7);
    const dates = view === "daily" ? [shiftIso("2026-12-07", w)] : [0, 1, 2, 3, 4].map((d) => shiftIso(mon, d));
    const start = SPOT + shift[w] - 20;
    const path = view === "daily" ? [paths[w][4] + shift[w]] : paths[w].map((p) => p + shift[w]);
    const bars = sampleBars(dates, start, path);
    const o = outcomeOf(bars)!;
    const move = (s: PlanSpec, d: number): PlanSpec => ({
      ...s, startPrice: (s.startPrice ?? SPOT) + d, hold: s.hold != null ? s.hold + d : null, statedHigh: s.statedHigh != null ? s.statedHigh + d : null, statedLow: s.statedLow != null ? s.statedLow + d : null,
      close: s.close ? { ifHold: s.close.ifHold != null ? s.close.ifHold + d : null, ifNot: s.close.ifNot != null ? s.close.ifNot + d : null } : null,
      inner: s.inner ? { ...s.inner, lo: s.inner.lo + d, hi: s.inner.hi + d } : null, outer: s.outer ? { ...s.outer, lo: s.outer.lo + d, hi: s.outer.hi + d } : null,
      breakout: s.breakout ? { level: s.breakout.level + d, next: s.breakout.next != null ? s.breakout.next + d : null } : null,
      breakdown: s.breakdown ? { level: s.breakdown.level + d, next: s.breakdown.next != null ? s.breakdown.next + d : null } : null,
      ladder: s.ladder.map((x) => x + d),
    });
    const ours = move(specOfOurPlan(ours0), shift[w] - 20);
    const spectr = move(specOfOutsidePlan("SPECTR", his, null), shift[w] - 20);
    const savedAt = etWallToEpochMs(dates[0], 9 * 60 + 35) - (view === "daily" ? 0 : 2 * 86_400_000);
    const gradedAt = etWallToEpochMs(dates[dates.length - 1], 16 * 60 + 40);
    windows.push({
      key: `${view}:${dates[0]}`, startIso: dates[0], endIso: dates[dates.length - 1],
      plans: [
        { who: "ours", name: "Ours", kind: "saved", id: null, savedAtMs: savedAt, spec: ours, grade: gradePlan(ours, o), outcome: o, gradedAtMs: gradedAt, note: "sample" },
        { who: "outside", name: "SPECTR", kind: "pasted", id: 900 + w, savedAtMs: savedAt + 3_600_000, spec: spectr, grade: gradePlan(spectr, o), outcome: o, gradedAtMs: gradedAt, note: null, parsed: his },
      ],
    });
  }
  const cur = ours0.window;
  windows.push({
    key: cur.key, startIso: cur.startIso, endIso: cur.endIso,
    plans: [
      { who: "ours", name: "Ours", kind: "saved", id: null, savedAtMs: ours0.readAtMs ?? nowMs, spec: specOfOurPlan(ours0), grade: null, outcome: null, gradedAtMs: null, note: "sample" },
      { who: "outside", name: "SPECTR", kind: "pasted", id: 904, savedAtMs: etWallToEpochMs("2026-12-13", 95), spec: specOfOutsidePlan("SPECTR", his, ours0.spot), grade: null, outcome: null, gradedAtMs: null, note: null, parsed: his },
    ],
  });
  const sc = buildScorecard(view, windows, nowMs, "sample", "Sample edition: made-up bars and plans, graded by the real rules.");
  return { ...sc, fixture: "sample" };
}
