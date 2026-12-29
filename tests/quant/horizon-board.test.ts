// The Models horizon boards (owner, Sunday, December 13, 2026, 11:58 PM ET) and the share card for every horizon (owner,
// Monday, December 14, 2026, 12:04 and 12:08 AM ET): the 0DTE, Month and 3 Months boards from real inputs only, odds
// with their expiry, every face at most 40 words, no banned word anywhere the board can show, copy or draw, the share
// chart's candles, bands that widen with the square root of trading time, level lines and labels, the gatherer's honest
// "not read", the two formats, and the registry (shared/horizonBoard.ts, shared/shareChart.ts, server/horizonBoard.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { addDays, etWallToEpochMs } from "../../shared/exchangeCalendar";
import { buildGamePlan, planWallNames } from "../../shared/gamePlan";
import { fixtureInputs } from "../../shared/gamePlanFixture";
import { BANNED_WORDS_RE } from "../../shared/gamePlanRules";
import { CARD_WORD_BUDGET } from "../../shared/aiContext";
import { priceRegimes } from "../../shared/priceRegimes";
import {
  ALL_HORIZON_CARDS, BOARD_HORIZONS, CARD_TITLE, HORIZON_CARDS, HORIZON_GAPS, REGISTRY_TITLE, boardExpiries, boardTitle, buildHorizonBoard, cardId, cardOf,
  horizonAi, horizonBannedWord, horizonBoardStrings, horizonDetails, horizonFaces, horizonImageSpec, horizonTag, type BoardHorizon, type HorizonBoardInputs,
} from "../../shared/horizonBoard";
import { faceStrings, faceWords, weekImageSpec, buildWeekBoard, type WeekBoardInputs } from "../../shared/weekBoard";
import { BAND_SAMPLES, PAST_SHARE, SHARE_FORMATS, SHARE_NOTICE, buildShareChart, dayChange, quarterHourCandles, shareCardTexts, weeklyCandles } from "../../shared/shareChart";
import { gatherHorizonInputs, type HorizonBoardDeps } from "../../server/horizonBoard";
import { PANELS, STACK_KEYS } from "../../shared/workspacePanels";
import { dayTable, timingWeeks, type DayBar } from "../../shared/dowTiming";

const MON_1030 = etWallToEpochMs("2026-12-14", 10 * 60 + 30);
const EMOJI = /\p{Extended_Pictographic}/u;
const END: Record<BoardHorizon, string> = { daily: "2026-12-14", monthly: "2027-01-15", quarterly: "2027-03-19" };

/** Made-up daily bars ending Friday, December 11, 2026 (sample data). */
function bars(untilIso = "2026-12-11", n = 400): DayBar[] {
  const out: DayBar[] = [];
  let d = new Date(`${untilIso}T12:00:00Z`).getTime();
  let c = 7066;
  for (let k = 0; out.length < n; k++) {
    const iso = new Date(d).toISOString().slice(0, 10), dow = new Date(d).getUTCDay();
    if (dow >= 1 && dow <= 5) { const o = c - ((k * 7) % 23) + 11; out.push({ date: iso, open: o, high: Math.max(o, c) + 14 + (k % 5), low: Math.min(o, c) - 12 - (k % 4), close: c }); c = c - ((k * 13) % 17) + 8; }
    d -= 86_400_000;
  }
  return out.reverse();
}
/** Made-up 5-minute bars of Friday, December 11 and Monday, December 14, 2026 to 10:30 AM. */
function intraday(nowMs = MON_1030) {
  const out: Array<{ t: number; o: number; h: number; l: number; c: number }> = [];
  for (const iso of ["2026-12-11", "2026-12-14"]) for (let m = 570; m < 960; m += 5) {
    const t = etWallToEpochMs(iso, m);
    if (t >= nowMs) break;
    const c = 7060 + Math.sin(m / 30) * 12;
    out.push({ t, o: c - 2, h: c + 4, l: c - 5, c });
  }
  return out;
}

function inputs(h: BoardHorizon, nowMs = MON_1030, over: Partial<HorizonBoardInputs> = {}): HorizonBoardInputs {
  const gi = fixtureInputs(h, nowMs);
  const plan = buildGamePlan(gi);
  const exps = boardExpiries(h, plan.window.startIso, plan.window.endIso);
  const daily = bars();
  return {
    horizon: h, nowMs, sample: false, plan, cdf: gi.model!.cdf, oddsWhy: null, vixTerm: 1.08,
    daily: { state: "ok", reason: null, asOfMs: nowMs, value: daily },
    intraday: { state: "ok", reason: null, asOfMs: nowMs, value: intraday(nowMs) },
    terms: { state: "ok", reason: null, asOfMs: nowMs, value: exps.map((e, k) => ({ expiry: e.iso, oneSigma: 58 * Math.sqrt(k + 1) * (h === "daily" ? 1 : 2) })) },
    expiries: exps.map((e, k) => ({ ...e, heat: { state: "ok", reason: null, callWall: 7150 + k * 10, putWall: 7000 - k * 25, sign: k % 2 ? 1 : -1, readAtMs: nowMs - 180_000 }, maxPain: { value: 7075 + k * 25, reason: null } })),
    maxPainAtMs: nowMs - 180_000,
    stacks: { state: "ok", reason: null, asOfMs: nowMs, value: { h1: { alignment: "bull", line: 7061.4 }, m15: { alignment: "mixed", line: 7066.2 }, m5: { alignment: "bear", line: 7068 } } },
    events: { state: "ok", reason: null, asOfMs: nowMs, value: [{ iso: "2026-12-14", events: [{ title: "Empire State 8:30am", time: "8:30am et", estimated: false }] }, { iso: "2026-12-16", events: [{ title: "FOMC Decision", time: "2:00 PM ET", estimated: false }] }, { iso: "2027-01-13", events: [{ title: "CPI Release", time: "8:30 AM ET", estimated: false }] }] },
    eventsFrom: "the official calendars (sample)",
    vix: { state: "ok", reason: null, asOfMs: nowMs, value: daily.slice(-40).map((b, k) => ({ date: b.date, close: 18 + (k % 7) * 0.8 })) },
    vix1d: { value: 14.2, asOfMs: nowMs - 60_000, reason: null },
    opening: h === "daily" ? { state: "rereading", inCharge: true, readAtMs: nowMs - 300_000, lockedAtMs: null, reason: null } : null,
    path: h === "daily" ? { state: "ok", reason: null, asOfMs: nowMs, basis: "dealer overlay (heuristic, untested): pin pull", value: Array.from({ length: 27 }, (_, k) => ({ atMs: nowMs + k * 15 * 60_000 * (330 / 390), median: 7066 + k, up1: 7066 + k + 3 * Math.sqrt(k + 1), dn1: 7066 + k - 3 * Math.sqrt(k + 1) })).map((x, k) => ({ ...x, atMs: etWallToEpochMs("2026-12-14", 630 + k * 12) })) } : { state: "not_read", reason: "not asked on this view", asOfMs: null, value: [], basis: null },
    years: h === "quarterly" ? { state: "ok", reason: null, asOfMs: nowMs, value: priceRegimes(Array.from({ length: 5200 }, (_, k) => ({ date: addDays("2006-01-02", Math.floor(k * 7 / 5)), close: 1200 * Math.exp(k / 2600) * (1 + 0.1 * Math.sin(k / 400)) }))) } : { state: "not_read", reason: "not asked on this view", asOfMs: null, value: null },
    nested: [{ seg: "day", endIso: "2026-12-14", lo: 7008, hi: 7124 }, { seg: "week", endIso: "2026-12-18", lo: 6939, hi: 7193 }, { seg: "month", endIso: "2027-01-15", lo: 6851, hi: 7281 }],
    ...over,
  };
}

test("titles and horizon tags carry real dates with the year", () => {
  assert.equal(horizonTag("week", "2026-12-18", "2026-12-14"), "Week to Fri Dec 18, 2026");
  assert.equal(horizonTag("month", "2027-01-15", "2026-12-14"), "Month to Fri Jan 15, 2027");
  assert.equal(horizonTag("quarter", "2027-03-19", "2026-12-14"), "3 months to Fri Mar 19, 2027");
  assert.equal(horizonTag("day", "2026-12-14", "2026-12-14"), "Today");
  assert.equal(horizonTag("day", "2026-12-14", "2026-12-13"), "Next session Mon Dec 14, 2026");
  assert.equal(boardTitle("daily", "2026-12-14"), "SPX 0DTE, Monday, December 14, 2026");
  assert.equal(boardTitle("monthly", "2027-01-15"), "SPX month to Friday, January 15, 2027");
  assert.equal(boardTitle("quarterly", "2027-03-19"), "SPX 3 months to Friday, March 19, 2027");
});

test("the expiries each view lists: today's, each week's last to the month's end, each monthly to the 3-month end", () => {
  assert.deepEqual(boardExpiries("daily", "2026-12-14", "2026-12-14"), [{ iso: "2026-12-14", tag: "daily" }]);
  // Christmas and New Year's Day are Fridays in 2026: those weeks end on Thursday.
  assert.deepEqual(boardExpiries("monthly", "2026-12-14", "2027-01-15").map((e) => `${e.iso}:${e.tag}`), ["2026-12-18:quarterly", "2026-12-24:weekly", "2026-12-31:weekly", "2027-01-08:weekly", "2027-01-15:monthly"]);
  assert.deepEqual(boardExpiries("quarterly", "2026-12-14", "2027-03-19").map((e) => `${e.iso}:${e.tag}`), ["2026-12-18:quarterly", "2027-01-15:monthly", "2027-02-19:monthly", "2027-03-19:quarterly"]);
});

for (const h of BOARD_HORIZONS) {
  test(`${h}: only real numbers, odds with their expiry, every face at most 40 words, no banned word anywhere`, () => {
    const b = buildHorizonBoard(inputs(h));
    assert.equal(b.endIso, END[h]);
    const f = horizonFaces(b);
    const faces = [f.trend, f.levels, f.range, f.expiries, f.events, f.strip, ...f.periods.cards];
    for (const x of faces) {
      assert.ok(faceWords(x) <= CARD_WORD_BUDGET, `${x.id}: ${faceWords(x)} words: ${faceStrings(x).join(" | ")}`);
      // Every odds figure sits on a face that names its backing; option-priced odds carry the expiry's full date.
      if (x.rows.some((r) => r.some((c) => c.odds))) {
        assert.equal(x.odds?.basis, "option-priced", x.id);
        assert.match(x.sub ?? "", /option-priced, [A-Z][a-z]{2} \d{1,2}, \d{4}$/, x.id);
      }
    }
    assert.ok(b.levels.rows.length >= 3 && b.levels.rows.every((r) => r.odds != null), "levels with odds off the grid");
    assert.equal(b.range.bands.length, 3);
    assert.ok(b.chart && b.chart.candles.length > 5 && b.chart.bands.length === 3, "the chart has candles and three bands");
    assert.equal(horizonBannedWord(b), null);
    for (const s of horizonBoardStrings(b)) assert.ok(!EMOJI.test(s), s);
    // Details and Copy for AI for every card of the view.
    const d = horizonDetails(b), ai = horizonAi(b);
    for (const id of HORIZON_CARDS[h]) { assert.ok(d[id]?.length >= 2, id); assert.ok(ai[id]?.title, id); }
    // Each gap is said in the Details.
    for (const g of HORIZON_GAPS[h]) assert.ok(Object.values(d).flat().some((x) => x.startsWith(`Not built: ${g.part.charAt(0).toLowerCase()}`)), g.part);
  });
}

test("0DTE: price against the plan's levels, today's own priced move, VIX1D, the path to the close labelled as a heuristic", () => {
  const b = buildHorizonBoard(inputs("daily"));
  const f = horizonFaces(b);
  assert.ok(f.range.rows.some((r) => r[0].t === "By the close"));
  assert.equal(b.range.byClose?.sigma, 58);
  assert.ok(f.strip.rows.some((r) => r[0].t === "VIX1D" && r[1].t === "14.20"));
  assert.ok(f.trend.rows.map((r) => r[0].t).join(",") === "60 min,15 min,5 min,Day");
  assert.ok(f.periods.cards.length >= 3 && f.periods.cards.length <= 7);
  assert.match(f.periods.sub, /^Heuristic dealer overlay, untested; not a forecast$/);
  assert.ok(f.levels.notes.some((n) => /^Opening re-read/.test(n)));
  // Not read, with the reason, when the path is not built.
  const nb = buildHorizonBoard(inputs("daily", MON_1030, { path: { state: "not_read", reason: "Heatseeker's 0DTE map was not built (the option chain was not read)", asOfMs: null, value: [], basis: null }, vix1d: { value: null, asOfMs: null, reason: "Schwab returned no $VIX1D quote" } }));
  const g = horizonFaces(nb);
  assert.match(g.periods.notRead ?? "", /^Not read: Heatseeker's 0DTE map was not built$/);
  assert.ok(g.strip.rows.some((r) => r[0].t === "VIX1D" && r[1].t === "not read"));
});

test("Month and 3 Months: month pivots with odds, monthly expiries marked, weeks and months as steps from their own expiries", () => {
  const m = buildHorizonBoard(inputs("monthly"));
  assert.ok(m.levels.rows.some((r) => r.name === "Month R1") && m.levels.rows.some((r) => r.name === "Month S1"));
  assert.equal(m.periods.cards.length, 5);
  assert.equal(m.periods.cards[0].label, "Week to Fri Dec 18, 2026");
  assert.ok(m.periods.cards.every((c) => c.priced));
  assert.ok(horizonFaces(m).expiries.rows.some((r) => / M$/.test(r[0].t)));
  const q = buildHorizonBoard(inputs("quarterly"));
  assert.equal(q.periods.cards.length, 4);
  assert.equal(q.periods.cards[3].label, "To Fri Mar 19, 2027");
  const qs = horizonFaces(q).strip;
  assert.equal(qs.title, "Years context");
  assert.ok(qs.rows.length >= 1 && !qs.notRead, faceStrings(qs).join(" | "));
});

test("the share chart: real candles, the 50/75/90 bands opened from the price by the square root of trading time, boxes, routes, levels", () => {
  const b = buildHorizonBoard(inputs("monthly"));
  const c = b.chart!;
  assert.equal(c.pastShare, PAST_SHARE);
  assert.deepEqual(c.bands.map((x) => x.coverage), [0.9, 0.75, 0.5]);
  for (const band of c.bands) {
    assert.equal(band.pts.length, BAND_SAMPLES + 1);
    assert.equal(band.pts[0].lo, c.spot); assert.equal(band.pts[0].hi, c.spot);
    const mid = band.pts[BAND_SAMPLES / 4];
    // A quarter of the way in trading time, the band is half as wide as at its end (the square root).
    assert.ok(Math.abs((mid.hi - c.spot) - 0.5 * (band.hi - c.spot)) < 1e-9);
    assert.equal(band.pts[BAND_SAMPLES].x, 1);
  }
  assert.ok(c.boxes.length === 5 && c.boxes.every((x) => x.x > c.nowX && x.x <= 1));
  assert.ok(c.routes.length >= 2 && c.routes.every((r) => r.pts[0].price === c.spot && /^(Upper|Base|Lower) path [\d,]+$/.test(r.label)));
  assert.ok(c.nested.some((n) => n.label === "Week to Fri Dec 18, 2026"));
  assert.ok(c.levels.some((l) => l.name === planWallNames(b.plan).up && l.style === "solid") && c.levels.some((l) => /^Calming above/.test(l.name) && l.tone === "call"));
  assert.ok(c.legend.includes("Paths through model levels, not forecasts."));
  // 15-minute candles inside the session only; weeks rolled from days.
  assert.ok(quarterHourCandles(intraday()).every((k) => k.iso === "2026-12-11" || k.iso === "2026-12-14"));
  assert.equal(weeklyCandles(bars(), 26).length, 26);
  // No bands without option-priced odds, and it says so.
  const nb = buildHorizonBoard(inputs("monthly", MON_1030, { cdf: null, oddsWhy: "the view's odds are not option-priced right now" }));
  assert.equal(nb.chart!.bands.length, 0);
  assert.ok(nb.chart!.notes.some((n) => /^Option-priced bands not drawn/.test(n)));
  assert.ok(buildShareChart({ nowMs: MON_1030, spot: 7066, candles: [], candleKind: "daily", projStartMs: MON_1030, endIso: "2026-12-18", bands: [], bandsExpiry: null, bandsWhy: null, boxes: [], nested: [], routes: [], levels: [], current: "Week to Fri Dec 18, 2026" }).candles.length === 0);
});

test("the share card: 16:9 by default and the full picture, a headline row, at most four rail blocks, the strip, the ladders, the notice", () => {
  assert.deepEqual(SHARE_FORMATS.card.out, [2400, 1350]);
  assert.deepEqual(SHARE_FORMATS.full.out, [4000, 2600]);
  for (const f of ["card", "full"] as const) assert.equal(Math.round(SHARE_FORMATS[f].width * SHARE_FORMATS[f].scale), SHARE_FORMATS[f].out[0]);
  for (const h of BOARD_HORIZONS) {
    const s = horizonImageSpec(buildHorizonBoard(inputs(h)));
    assert.equal(s.format, "card");
    // Both formats: the trend (compact, review of #382), levels, priced range and walls.
    assert.deepEqual(s.rail.map((x) => x.label), ["Trend", "Key levels", "Priced range", "Expiry levels"]);
    assert.equal(s.rail[0].compact, true);
    assert.deepEqual(horizonImageSpec(buildHorizonBoard(inputs(h)), "full").rail.map((x) => x.label), ["Trend", "Key levels", "Priced range", "Expiry levels"]);
    // One structure for every step card: Up, the chop zone (and its edges by name), Down, then the event on its own line.
    assert.ok(s.strip.cards.length >= 1 && s.strip.cards.length <= 5);
    for (const c of s.strip.cards) {
      // Every step prints its own three lines, even when they match the step before (third review of #382).
      assert.ok(!c.repeat && !c.lines.some((l) => /^Levels as /.test(l.t)), c.label);
      const main = c.lines.filter((l) => l.kind === "main" || l.kind === "chop");
      assert.deepEqual(main.map((l) => (l.label === "At" ? "Chop" : l.label)), ["Up", "Chop", "Down"], c.lines.map((l) => l.t).join(" | "));
      assert.match(main[0].t, /^Upside/); assert.match(main[1].t, /^(Chop zone|Price at a level cluster)/); assert.match(main[2].t, /^Downside/);
      assert.equal(c.lines[c.lines.length - 1].kind, "event");
      // A chance always keeps its noun (review of #382: "· 30%").
      for (const l of c.lines) assert.ok(!/\d%(?! close inside)/.test(l.t), l.t);
    }
    assert.equal(s.ticker, "SPX"); assert.equal(s.price, "7,066");
    assert.equal(s.notice, SHARE_NOTICE);
    assert.equal(s.ladders.length, 2);
    assert.ok(s.ladders.every((l) => /^Ladder (up|down) [\d,]+( · [\d,]+){0,3}$/.test(l)), s.ladders.join(" / "));
    assert.match(s.rail[1].sub ?? "", /^close odds, [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
    const t = shareCardTexts(s);
    assert.ok(!t.some((x) => BANNED_WORDS_RE.test(x)), t.find((x) => BANNED_WORDS_RE.test(x)));
    assert.ok(/\d{4}/.test(s.horizon), s.horizon);
    assert.match(s.asOf, /^As of \d{1,2}:\d{2} (AM|PM) ET, [A-Z][a-z]+, [A-Z][a-z]+ \d{1,2}, \d{4}$/);
    assert.equal(horizonImageSpec(buildHorizonBoard(inputs(h)), "full").file.endsWith("-full"), true);
  }
  assert.equal(horizonImageSpec(buildHorizonBoard({ ...inputs("monthly"), sample: true })).sample, true);
  // The day's change: during the session the price against the last close; on a closed day the last two closes, dated.
  const cl = [{ date: "2026-12-10", close: 7000 }, { date: "2026-12-11", close: 7066 }];
  assert.equal(dayChange(7080, cl, MON_1030)?.text, "+14.00 (+0.20%) today");
  assert.equal(dayChange(7066, cl, etWallToEpochMs("2026-12-13", 60))?.text, "+66.00 (+0.94%) on Fri Dec 11, 2026");
});

test("the Week image is the same share card: the week's candles, bands and day boxes, the levels with the year on wall names", () => {
  const nowMs = MON_1030;
  const gi = fixtureInputs("weekly", nowMs);
  const daily = bars();
  const WEEK = [0, 1, 2, 3, 4].map((d) => addDays("2026-12-14", d));
  const wi: WeekBoardInputs = {
    nowMs, sample: false, plan: buildGamePlan(gi), cdf: gi.model!.cdf, oddsWhy: null, vixTerm: 1.08,
    daily: { state: "ok", reason: null, asOfMs: nowMs, value: daily },
    terms: { state: "ok", reason: null, asOfMs: nowMs, value: WEEK.map((expiry, k) => ({ expiry, oneSigma: 58 * Math.sqrt(k + 1) })) },
    vix: { state: "ok", reason: null, asOfMs: nowMs, value: daily.slice(-40).map((b, k) => ({ date: b.date, close: 18 + k * 0.1 })) },
    stacks: { state: "ok", reason: null, asOfMs: nowMs, value: { h1: { alignment: "bull", line: 7061 }, m15: { alignment: "mixed", line: 7066 } } },
    expiries: WEEK.map((iso, k) => ({ iso, heat: { state: "ok", reason: null, callWall: 7150 + k * 10, putWall: 7000 - k * 25, sign: -1, readAtMs: nowMs }, maxPain: { value: 7075, reason: null } })),
    maxPainAtMs: nowMs, timing: { table: dayTable(timingWeeks(daily, null)), reason: null, passFace: null, detail: "" },
    events: { state: "ok", reason: null, asOfMs: nowMs, value: [] },
  };
  const s = weekImageSpec(buildWeekBoard(wi));
  assert.equal(s.horizon, "Week of Dec 14–18, 2026");
  assert.ok(s.chart && s.chart.candles.length === 10 && s.chart.bands.length === 3 && s.chart.boxes.length === 5);
  assert.ok(s.chart.levels.some((l) => l.name === "Calming above Dec 18, 2026" && l.tone === "call" && l.style === "dashed"));
  assert.equal(s.strip.cards.length, 5);
  assert.equal(s.rail.length, 4);
  assert.equal(weekImageSpec(buildWeekBoard(wi), "full").rail.length, 4);
  assert.deepEqual(s.strip.cards[0].lines.filter((l) => l.label).map((l) => l.label), ["Up", "Chop", "Down"]);
  assert.equal(s.strip.cards[0].lines[s.strip.cards[0].lines.length - 1].t, "No scheduled event");
});

test("the gatherer: one chain read for every expiry, each part fails on its own with a plain reason, nothing filled in", async () => {
  const asked: number[] = [];
  const deps = (over: Partial<HorizonBoardDeps> = {}): HorizonBoardDeps => ({
    sample: false,
    plan: async (v) => buildGamePlan(fixtureInputs(v, MON_1030)),
    models: async () => ({ data: { horizons: { monthly: { targetIso: "2027-01-15", vol: { termRatio: 1.1 }, audit: { scenarioProbSource: "risk-neutral-implied", impliedCdfGrid: { expiry: "2027-01-15", points: fixtureInputs("monthly", MON_1030).model!.cdf!.points } } } } }, reason: null }),
    fractal: async () => ({ daily: { state: "ok", asOfMs: 1, value: bars() }, terms: { state: "ok", asOfMs: 1, value: [{ expiry: "2026-12-18", oneSigma: 100 }] } }),
    heats: async (ex) => { asked.push(ex.length); return ex.map((iso) => ({ iso, data: { expiry: iso, chainAsOfMs: 5, totals: { callWall: 7200, putWall: 7000, gexSignAtSpot: 1 } }, reason: null })); },
    audit: async () => ({ data: { chainAsOfMs: 9, audit: { expiries: [{ expiry: "2027-01-15", maxPain: 7080, oi: 10 }] } }, reason: null }),
    stacks: async () => ({ asOf: 1, tfs: { "1h": { alignment: "bull", ema13: 7060 }, "15m": { alignment: "bear", ema13: 7070 }, "5m": { alignment: "mixed", ema13: 7065 } } }),
    econ: async () => ({ data: { asOf: 1, days: [{ iso: "2026-12-16", events: [{ kind: "EARN", title: "MU AC", timeLabel: "4:05 PM ET" }, { kind: "ECON", title: "Retail Sales 8:30am", timeLabel: "8:30 AM ET" }] }] }, reason: null }),
    vol: async () => [{ date: "2026-12-16", type: "fomc", label: "FOMC Decision" }, { date: "2027-01-13", type: "cpi", label: "CPI Release" }, { date: "2026-12-16", type: "vix_exp", label: "VIX Dec Exp" }],
    vix: async () => ({ bars: bars().slice(-40).map((b) => ({ date: b.date, close: 20 })), reason: null, asOfMs: 1 }),
    vix1d: async () => { throw new Error("socket hang up at 10.0.0.1"); },
    intraday: async () => ({ bars: [], reason: "Schwab returned no 15-minute $SPX bars", asOfMs: null }),
    opening: async () => null,
    path: async () => ({ data: null, reason: "Heatseeker's 0DTE map was not built (the option chain was not read)" }),
    history: async () => null,
    ...over,
  });
  const i = await gatherHorizonInputs("monthly", MON_1030, deps());
  assert.deepEqual(asked, [5], "one chain read for the five expiries");
  assert.equal(i.expiries.length, 5);
  assert.ok(i.cdf);
  // Month: the earnings from the calendar read and the tier-one dates from the vol calendar, with Eastern times.
  const ev = i.events.value.flatMap((d) => d.events.map((e) => `${d.iso} ${e.time} ${e.title}`));
  assert.ok(ev.includes("2026-12-16 2:00 PM ET FOMC Decision") && ev.includes("2026-12-16 4:05 PM ET MU AC") && ev.includes("2027-01-13 8:30 AM ET CPI Release"), ev.join(" | "));
  assert.ok(!ev.some((x) => /Retail Sales/.test(x)), "the month lists tier-one releases, not every weekly release");
  const b = buildHorizonBoard(i);
  assert.equal(horizonBannedWord(b), null);
  // A thrown error's text never reaches a card.
  const d = await gatherHorizonInputs("daily", MON_1030, deps());
  assert.equal(d.vix1d.reason, "Schwab's $VIX1D quote was not read");
  assert.equal(d.path.state, "not_read");
  const db = buildHorizonBoard(d);
  assert.ok(!horizonBoardStrings(db).some((s) => /10\.0\.0\.1|socket/.test(s)));
});

test("registry: every horizon card is a registered Models card with a short title; they draw on their own view only", () => {
  assert.equal(ALL_HORIZON_CARDS.length, 21);
  for (const id of ALL_HORIZON_CARDS) {
    assert.ok(STACK_KEYS.includes(id), id);
    const p = PANELS.find((x) => x.key === id)!;
    assert.ok(p && p.home === "Models" && p.title.length <= 24, `${id}: ${p?.title}`);
    const o = cardOf(id)!;
    assert.equal(cardId(o.horizon, o.kind), id);
    assert.equal(p.title, REGISTRY_TITLE[o.horizon][o.kind]);
    assert.ok(CARD_TITLE[o.horizon][o.kind]);
  }
  const reg = readFileSync(new URL("../../client/src/workspace/registry.tsx", import.meta.url), "utf8");
  for (const id of ALL_HORIZON_CARDS) assert.ok(reg.includes(`"${id}"`), id);
  const cards = readFileSync(new URL("../../client/src/components/models/HorizonBoardCards.tsx", import.meta.url), "utf8");
  assert.ok(/horizon === want && symbol === "\^GSPC" && !years/.test(cards), "a card draws on its own view of SPX only");
  // Copy image follows the view on screen (owner, 2026-12-14, 1:43 AM ET), never another view's picture: the week board
  // on Week, the view's own board otherwise; no button on the years zoom; SPX only, said, on SPY.
  const btn = readFileSync(new URL("../../client/src/components/models/WeekImageButton.tsx", import.meta.url), "utf8");
  assert.ok(btn.includes('horizon === "weekly"\n    ? fetchWeekBoard(qc).then((b) => weekImageSpec(b, format))\n    : fetchHorizonBoard(qc, horizon as BoardHorizon).then((b) => horizonImageSpec(b, format))'));
  assert.ok(btn.includes("if (years) return null;"));
  assert.ok(btn.includes('const spxOnly = symbol !== "^GSPC";') && btn.includes('"Copy image: SPX only"') && btn.includes("`Copy ${word} image`"));
  for (const f of ["client/src/components/models/HorizonBoardCards.tsx", "client/src/components/models/WeekImageButton.tsx", "client/src/lib/shareCardImage.ts"]) assert.ok(!/:has\(|has-\[/.test(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8")), f);
});

test("a period's chop zone lies inside its own range and names its edges; no empty span; ladder levels read (review of #382)", async () => {
  const { periodRead, readLines, readShort, stepLines, edgeShown, latestPivotsNote } = await import("../../shared/periodRead");
  const levels = [{ name: "Pivot", price: 7530 }, { name: "R1", price: 7580 }, { name: "Ceiling", price: 7600 }];
  // The hour's narrow range holds no level: no zone past the range, said plainly (never a zone that contradicts Upside).
  const r = periodRead({ spot: 7552, levels, range: { lo: 7545, hi: 7562 }, cdf: null, expiryIso: "2026-12-21", levelsFrom: "x" });
  assert.deepEqual([r.up.length, r.down.length], [0, 0], "no level inside the hour's narrow range");
  assert.equal(r.chop, null);
  assert.equal(readShort(r).chop, "Chop zone: none inside the range");
  assert.equal(readLines(r).above, "Upside: no level before the range top 7,562");
  // With the plan's ladder levels (Prior-day high 7,557, Second pin 7,572) the same hour reads them.
  const lad = [...levels, { name: "Prior-day high", price: 7557 }, { name: "Second pin", price: 7572 }];
  const r2 = periodRead({ spot: 7552, levels: lad, range: { lo: 7520, hi: 7562 }, cdf: null, expiryIso: "2026-12-21", levelsFrom: "x" });
  assert.deepEqual(r2.up.map((l) => l.price), [7557]);
  assert.deepEqual(r2.chop && [r2.chop.lo, r2.chop.hi], [7530, 7557]);
  assert.equal(readShort(r2).chop, "Chop zone 7,530–7,557 (pivot to prior-day high)");
  // The range edge is hidden when within 3 points or a tenth of the half-range of the last level listed.
  const e = periodRead({ spot: 7552, levels, range: { lo: 7500, hi: 7581 }, cdf: null, expiryIso: "2026-12-21", levelsFrom: "x" });
  assert.equal(readShort(e).above, "Upside 7,580");
  assert.equal(edgeShown([{ name: "R1", price: 7580 }], 7581, 7500, 7600), false);
  assert.equal(edgeShown([{ name: "R1", price: 7580 }], 7640, 7500, 7640), true);
  // A chance keeps its noun.
  const cdf = { expiry: "2026-12-21", points: [{ k: 7400, p: 0 }, { k: 7700, p: 1 }] };
  const o = periodRead({ spot: 7552, levels, range: { lo: 7500, hi: 7600 }, cdf, expiryIso: "2026-12-21", levelsFrom: "x" });
  assert.match(readShort(o).chop, /, \d+% close inside$/);
  assert.ok(stepLines(o, null, "No scheduled event").some((l) => /^pivot to R1 · \d+% close inside$/.test(l.t)));
  // Later steps whose prior period has not traded say so in one line.
  assert.equal(latestPivotsNote([{ name: "Mon", latestAsOf: null }, { name: "Tue", latestAsOf: "2026-12-21" }, { name: "Wed", latestAsOf: "2026-12-21" }, { name: "Thu", latestAsOf: "2026-12-21" }], "session"), "Tue–Thu use Monday's pivots until each prior session trades");
  assert.equal(latestPivotsNote([{ name: "Mon", latestAsOf: null }], "session"), null);
});

test("Christmas week: the header ends on the last trading day, the half day is marked, a finished day says whose levels (review of #382)", async () => {
  const { earlyCloseTag } = await import("../../shared/shareChart");
  const { weekSpan, reachedLine } = await import("../../shared/weekBoard");
  assert.equal(earlyCloseTag("2026-12-24"), "1 PM close");
  assert.equal(earlyCloseTag("2026-12-23"), null);
  assert.equal(weekSpan("2026-12-21"), "Dec 21–24, 2026");
  assert.equal(weekSpan("2026-12-14"), "Dec 14–18, 2026");
  const bar = { open: 7500, high: 7560, low: 7490, close: 7552 };
  assert.equal(reachedLine({ bar, reached: [{ name: "Ceiling", price: 7550 }] }, true), "Reached Ceiling (the plan's current levels)");
  assert.equal(reachedLine({ bar, reached: [{ name: "Ceiling", price: 7550 }] }), "Reached Ceiling 7,550, against the plan's current levels");
});

test("the share chart fits the candles, the 90% band and the levels near them; a far level is an edge tag, never stretching the scale (review of #382)", () => {
  const b = buildHorizonBoard(inputs("daily"));
  const c = b.chart!;
  const core = [...c.candles.flatMap((k) => [k.h, k.l]), ...c.bands.flatMap((x) => [x.lo, x.hi])];
  const lo = Math.min(...core), hi = Math.max(...core);
  // The scale hugs what matters: at most an eighth of the span plus a small pad past it on either side.
  assert.ok(c.yMin >= lo - (hi - lo) * 0.25 && c.yMax <= hi + (hi - lo) * 0.25, `${c.yMin}..${c.yMax} for ${lo}..${hi}`);
  for (const l of c.levels) assert.ok(l.price >= c.yMin && l.price <= c.yMax, l.name);
  for (const l of c.offScale) assert.ok(l.price < c.yMin || l.price > c.yMax, l.name);
  // The candles take about 45% of the width, the projection the rest.
  assert.equal(c.nowX, 0.45);
  // One clock on the 0DTE axis: a date where a session starts, else whole even hours.
  for (const t of c.times.filter((x) => !x.future)) assert.match(t.text, /^([A-Z][a-z]{2} \d{1,2}|\d{1,2} (AM|PM))$/, t.text);
  // Every level a step card names is drawn on the chart (or tagged at its edge).
  const drawn = [...c.levels, ...c.offScale].map((l) => Math.round(l.price));
  for (const card of b.periods.cards) if (card.read?.chop) for (const v of [card.read.chop.lo, card.read.chop.hi]) assert.ok(drawn.includes(Math.round(v)), `chop edge ${v}`);
});

test("Up and Down never list a level inside the card's own chop zone; a narrow zone is a level cluster; one at-price rule (third review of #382)", async () => {
  const { periodRead } = await import("../../shared/periodRead");
  const { planLadders } = await import("../../shared/gamePlan");
  // Every step card of every view (the fixtures that produced Week Wed/Thu "DOWN 7,550 inside CHOP 7,540–7,557").
  const reads = [
    ...BOARD_HORIZONS.flatMap((h) => buildHorizonBoard(inputs(h)).periods.cards.map((c) => c.read)),
  ].filter((r): r is NonNullable<typeof r> => !!r && !r.why);
  assert.ok(reads.length >= 8);
  for (const r of reads) {
    if (!r.chop) continue;
    for (const l of [...r.up, ...r.down]) assert.ok(!(l.price > r.chop.lo && l.price < r.chop.hi), `${l.name} ${l.price} inside ${r.chop.lo}–${r.chop.hi}`);
    if (r.up.length) assert.ok(r.up[0].price >= r.chop.hi);
    if (r.down.length) assert.ok(r.down[0].price <= r.chop.lo);
  }
  // The sample's Week Wed: a level 2 points under the price sits inside the zone, so Down starts at the zone's bottom.
  const lv = [{ name: "Put wall", price: 7550 }, { name: "Shelf below", price: 7540 }, { name: "Prior-week high", price: 7557 }, { name: "Second pin", price: 7562 }, { name: "Hold line", price: 7568 }];
  const w = periodRead({ spot: 7552.55, levels: lv, range: { lo: 7493, hi: 7612 }, cdf: null, expiryIso: "2026-12-23", levelsFrom: "x" });
  assert.deepEqual(w.chop && [w.chop.lo, w.chop.hi], [7540, 7557]);
  assert.deepEqual(w.down.map((l) => l.price), [7540]);
  // 7,562 is within a tenth of the standard deviation (5.9 points) of 7,557: one level.
  assert.deepEqual(w.up.map((l) => l.price).slice(0, 2), [7557, 7568]);
  // A zone under a quarter of the standard deviation is a level cluster, said so.
  const n = periodRead({ spot: 7552.55, levels: [{ name: "Put wall", price: 7546 }, { name: "Prior-week high", price: 7559 }], range: { lo: 7452, hi: 7652 }, cdf: null, expiryIso: "2026-12-23", levelsFrom: "x" });
  assert.equal(n.chop?.cluster, true);
  assert.match(stepLinesOf(n).find((l) => l.kind === "chop")!.t, /^Price at a level cluster 7,546–7,559$/);
  // Levels within a tenth of the standard deviation are one (the first given wins).
  const m = periodRead({ spot: 7500, levels: [{ name: "Ceiling", price: 7560 }, { name: "R1", price: 7562 }, { name: "Floor", price: 7440 }], range: { lo: 7400, hi: 7600 }, cdf: null, expiryIso: "2026-12-23", levelsFrom: "x" });
  assert.deepEqual(m.up.map((l) => l.name), ["Ceiling"]);
  // A ladder rung within a point of the price is not a rung ("Ladder down 7,552" under 7,552.55).
  const lad = planLadders([{ kind: "callWall", price: 7600 }, { kind: "recent:pdc", price: 7552 }, { kind: "putWall", price: 7500 }], 7552.55);
  assert.ok(!lad.down.some((r) => Math.abs(r.price - 7552) < 0.5), JSON.stringify(lad.down));
});
import { stepLines as stepLinesRaw } from "../../shared/periodRead";
const stepLinesOf = (r: Parameters<typeof stepLinesRaw>[0]) => stepLinesRaw(r, null, "No scheduled event");

test("the chart draws only the walls block's expiry's walls; the scale fits the recent sessions and marks a clipped older candle (third review of #382)", () => {
  const b = buildHorizonBoard(inputs("monthly"));
  const own = b.expiries.rows.find((r) => r.status === "ahead" && r.iso === b.endIso)!;
  const walls = b.chart!.levels.filter((l) => /^(Calming above|Swing below|Expiry max pain) /.test(l.name));
  assert.ok(walls.length >= 1);
  for (const l of walls) assert.ok(l.name.endsWith(fullDateOf(own.iso)), l.name);
  // Recent candles inside the range; an older one past it is marked with its date and year.
  const c = b.chart!;
  for (const k of c.candles.slice(-5)) assert.ok(k.h <= c.yMax + 1e-6 && k.l >= c.yMin - 1e-6);
  if (c.clipped.low) assert.match(clipTagOf("low", c.clipped.low), /^low [\d,]+ on [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
});
import { fullDate as fullDateOf } from "../../shared/fullDate";
import { clipTag as clipTagOf } from "../../shared/shareChart";

test("scale pills: one named level at its own price, never across the price, never two key levels, nothing dropped (third review of #382)", async () => {
  const { scaleGroups, isKeyLevel } = await import("../../shared/shareChart");
  const L = (name: string, price: number, tone: "hold" | "plain" | "put" | "call" | "pivot" | "pain" = "plain", style: "solid" | "dashed" | "dotted" = "solid", card = false) => ({ name, price, tone, style, ...(card ? { card } : {}) });
  // The sample's Week: floor 7,522, put wall 7,500, week pivot 7,471, day pivot 7,530, hold line 7,568 over a price of 7,552.55.
  const lv = [L("Ceiling", 7650), L("Call wall Dec 24, 2026", 7650, "call", "dashed"), L("Hold line", 7568, "hold"), L("Prior-week high", 7557, "plain", "solid", true),
    L("Floor", 7522), L("Put wall Dec 24, 2026", 7500, "put", "dashed"), L("Day pivot", 7530, "pivot", "dotted", true), L("Week pivot", 7471, "pivot", "dotted")];
  const yOf = (v: number) => 300 - (v - 7430) * (300 / 250);
  for (const rows of [3, 4, 8]) {
    const g = scaleGroups(lv, 7552.55, yOf, 34, rows);
    assert.equal(g.reduce((n, x) => n + x.members.length, 0), lv.length, "every level in one pill");
    for (const x of g) {
      assert.ok(x.members.every((m) => (m.price >= 7552.55) === (x.lead.price >= 7552.55)), `${x.lead.name}: across the price`);
      assert.ok(x.members.includes(x.lead));
    }
    if (rows === 8) for (const x of g) assert.ok(x.members.filter(isKeyLevel).length <= 1, x.members.map((m) => m.name).join(", "));
  }
  // With room, the put wall and the floor each name their own pill.
  const wide = scaleGroups(lv, 7552.55, yOf, 34, 8);
  assert.ok(wide.some((x) => x.lead.name.startsWith("Put wall")) && wide.some((x) => x.lead.name === "Floor"));
});

test("an event line on a card never loses \"(est.)\": it drops \"+n more\" and the time first (third review of #382)", async () => {
  const { eventFit } = await import("../../shared/shareChart");
  const w = "8:30 AM ET, Jobless claims (est.) +2 more";
  const under = (n: number) => (s: string) => s.length <= n;
  const cut = (s: string, keep: string) => s.slice(0, Math.max(1, 14 - keep.length)) + "…";
  assert.equal(eventFit(w, under(99), cut), w);
  assert.equal(eventFit(w, under(34), cut), "8:30 AM ET, Jobless claims (est.)");
  assert.equal(eventFit(w, under(21), cut), "Jobless claims (est.)");
  assert.match(eventFit(w, under(12), cut), / \(est\.\)$/);
  assert.equal(eventFit("No scheduled event", under(8), cut), "No event");
});

test("a cluster line keeps its close-inside chance; one chop-or-cluster rule across the steps (fourth review of #382)", async () => {
  const { periodRead, stepLines, unifyClusters } = await import("../../shared/periodRead");
  const cdf = { expiry: "2027-01-15", points: [{ k: 7300, p: 0 }, { k: 7800, p: 1 }] };
  const r = periodRead({ spot: 7552.55, levels: [{ name: "Put wall", price: 7546 }, { name: "Prior-week high", price: 7559 }], range: { lo: 7452, hi: 7652 }, cdf, expiryIso: "2027-01-15", levelsFrom: "x" });
  assert.equal(r.chop?.cluster, true);
  const sub = stepLines(r, null, "No scheduled event").find((l) => l.kind === "sub")!;
  assert.match(sub.t, /^cluster: .+ · \d+% close inside$/);
  // The same zone on a wider step would be a chop zone; across one board it reads as the first step had it.
  const wide = periodRead({ spot: 7552.55, levels: [{ name: "Put wall", price: 7546 }, { name: "Prior-week high", price: 7559 }], range: { lo: 7540, hi: 7565 }, cdf: null, expiryIso: "2027-01-08", levelsFrom: "x" });
  unifyClusters([r, wide]);
  assert.equal(wide.chop?.cluster, r.chop?.cluster);
  // On the Month board every step's chop line or cluster line carries its chance where the grid is its own expiry.
  const b = buildHorizonBoard(inputs("monthly"));
  const last = horizonImageSpec(b).strip.cards.at(-1)!;
  if (b.periods.cards.at(-1)!.read?.chop?.odds != null) assert.ok(last.lines.some((l) => /\d+% close inside$/.test(l.t)), last.lines.map((l) => l.t).join(" | "));
});

test("the scale pill's count always says \"more\" (fourth review of #382: \"Floor +5\" read as five points)", async () => {
  const { pillWords } = await import("../../shared/shareChart");
  const src = readFileSync(new URL("../../client/src/lib/shareCardImage.ts", import.meta.url), "utf8");
  assert.match(src, /return pillWords\(ns, /, "the picture's pills take their words from the one function");
  const names = ["Floor", "Turning point", "Unusual-volume area", "Week pivot"];
  let counted = 0;
  for (let n = 1; n <= names.length; n++) for (let room = 3; room <= 60; room++) for (const now of [false, true]) {
    const w = pillWords(names.slice(0, n), (t) => t.length <= room, now);
    for (const t of [w.one, ...(w.two ?? [])]) for (const m of t.matchAll(/ ?\+\d+(.*)$/g)) { counted++; assert.match(m[1], /^ more/, `a bare +n: ${t}`); }
  }
  assert.ok(counted > 20);
});

test("the share picture's clip mark steps clear of the path ends and band labels, inside the plot (review of #382)", async () => {
  const { boxesMeet, placeClipMark } = await import("../../shared/shareChart");
  const plot = { top: 100, bottom: 260 };
  const taken = [{ x: 300, y: 232, w: 150, h: 28 }, { x: 420, y: 110, w: 60, h: 28 }];
  for (const fromTop of [true, false]) for (const widths of [[320, 120], [200, 120], [460, 120]]) {
    const at = placeClipMark(widths, 40, 30, 32, plot, fromTop, taken);
    assert.ok(at && taken.every((t) => !boxesMeet(at.box, t)) && (fromTop ? at.box.y >= plot.top && at.box.y + at.box.h <= 180 : at.box.y >= 180 && at.box.y + at.box.h <= plot.bottom), JSON.stringify(at));
  }
  // The sample's case: the low's mark would cover "Lower 7,488" at the bottom, so it sits one row up with its date.
  assert.deepEqual(placeClipMark([320, 120], 40, 30, 32, plot, false, taken), { box: { x: 40, y: 198, w: 320, h: 30 }, text: 0 });
  // No clear row at full width: the date goes, never the clearance.
  const wall = [{ x: 200, y: 90, w: 60, h: 200 }];
  assert.equal(placeClipMark([320, 120], 40, 30, 32, plot, false, wall)?.text, 1);
  assert.equal(placeClipMark([320], 40, 30, 32, plot, false, wall), null);
  // Every picture in both formats is checked for it by the scan's one judge (W6 the week, W10 the other three).
  const scan = readFileSync(new URL("../ux/phone-layout-scan.mjs", import.meta.url), "utf8");
  assert.ok(scan.includes('bad.push(`clip mark "${m.text}" covers "${t.text}"`)'));
});

test("the levels card stays at most 40 words with its longest names and every note; the Details keep what gives way", () => {
  for (const h of BOARD_HORIZONS) for (const inCharge of [true, false]) for (const state of ["closed", "last_session"] as const) {
    const b = buildHorizonBoard({ ...inputs(h), sample: true });
    b.state = state;
    b.levels.rows = ["Hold line", "Ceiling", "Prior-month volume area high", "Pre-market volume area low", "Floor", "Month R2"].map((name, k) => ({ ...b.levels.rows[0], name, price: 7543 - k * 20 }));
    b.levels.holdSide = "above"; b.levels.holdPlace = "above ceiling";
    if (h === "daily") b.levels.opening = { state: "rereading", inCharge, readAtMs: b.nowMs, lockedAtMs: inCharge ? b.nowMs : null, reason: null };
    const f = horizonFaces(b).levels;
    assert.ok(faceWords(f) + 1 <= CARD_WORD_BUDGET, `${h}: ${faceWords(f)} words: ${faceStrings(f).join(" | ")}`);
    const d = horizonDetails(b)[cardId(h, "levels")].join(" ");
    assert.match(d, /sits above the price/); assert.match(d, h === "daily" ? /sits above the ceiling/ : /sits above the call wall/);
  }
  // The usual names keep both notes that matter: where the levels come from and the hold line's place.
  const b = buildHorizonBoard({ ...inputs("daily"), sample: true }); b.state = "closed";
  b.levels.rows = ["Hold line", "Ceiling", "Faster above", "Prior-day low", "Floor"].map((name, k) => ({ ...b.levels.rows[0], name, price: 7543 - k * 20 }));
  b.levels.holdSide = "above"; b.levels.holdPlace = "above ceiling"; b.levels.opening = { state: "pre", inCharge: false, readAtMs: null, lockedAtMs: null, reason: null };
  assert.deepEqual(horizonFaces(b).levels.notes, ["Pre-market map; re-read from 9:35 AM ET", "Hold line above ceiling"]);
});

test("a grid that cannot place the middle half of closes gives no odds anywhere, and says why (seen on the sample's 3 Months)", async () => {
  const { GRID_NARROW_WHY } = await import("../../shared/weekBoard");
  const i = inputs("quarterly");
  const points = [{ k: 7100, p: 0.43 }, { k: 7421, p: 0.58 }, { k: 7622, p: 0.71 }];
  const b = buildHorizonBoard({ ...i, cdf: { expiry: i.cdf!.expiry, points } });
  assert.equal(b.levels.oddsWhy, GRID_NARROW_WHY);
  assert.ok(b.levels.rows.length >= 3 && b.levels.rows.every((r) => r.odds == null));
  assert.equal(b.range.bands.length, 0);
  assert.ok(b.periods.cards.every((c) => c.read?.chop?.odds == null));
  assert.equal(horizonFaces(b).levels.sub, "Odds not read: the option grid is too narrow");
  assert.ok(horizonImageSpec(b).chart!.stepBand, "the priced move is drawn instead");
  assert.equal(horizonBannedWord(b), null);
  // A grid that reaches it is read as before.
  assert.equal(buildHorizonBoard(i).levels.oddsWhy, null);
});

test("a shortened level name still says what the level is (run 50931439853 drew \"Max +2 more\" and \"Day +2 more\")", async () => {
  const { shortLevelNames } = await import("../../shared/shareChart");
  for (const n of ["Max pain Dec 24", "Max pain", "Day pivot", "Week pivot", "Month R1", "Day S1", "Put wall Dec 22, 2026", "Call wall", "Prior-week high", "Shelf below", "Hold line", "Volatility flip", "Faster above", "Prior-day low", "Floor", "Ceiling"]) {
    const xs = shortLevelNames(n);
    assert.equal(xs[0], n);
    for (const x of xs) assert.ok(!/^(max|day|week|month|prior|put|call|second|faster|slower|(day|week|month) (high|low))$/i.test(x) && x.length <= n.length, `${n}: ${x}`);
  }
  assert.deepEqual(shortLevelNames("shelf below"), ["shelf below", "shelf", "shelf"]);
  assert.deepEqual(shortLevelNames("Max pain Dec 24"), ["Max pain Dec 24", "Max pain", "Pain"]);
  assert.deepEqual(shortLevelNames("Day pivot"), ["Day pivot", "Day pivot", "Pivot"]);
  assert.deepEqual(shortLevelNames("faster above"), ["faster above", "faster above", "faster above"]);
  assert.deepEqual(shortLevelNames("Prior-day low"), ["Prior-day low", "Prior low", "Prior low"]);
  assert.deepEqual(shortLevelNames("Prior-week high"), ["Prior-week high", "Prior-week high", "Prior-week high"]);
});

/** A canvas that records what is drawn; its letters are half their size wide (about Inter's average). */
function fakeDoc() {
  const drawn: Array<{ t: string; x: number; y: number }> = [];
  const canvas = () => {
    const ctx: any = new Proxy({ font: "", measureText: (t: string) => ({ width: String(t).length * 0.5 * Number(/([\d.]+)px/.exec(ctx.font)?.[1] ?? 12) }), fillText: (t: string, x: number, y: number) => { drawn.push({ t, x, y }); } } as any, {
      get: (o, k) => (k in o ? o[k] : String(k).startsWith("create") ? () => ({ addColorStop() {} }) : () => undefined), set: (o, k, v) => { o[k] = v; return true; } });
    return { width: 0, height: 0, getContext: () => ctx };
  };
  return { drawn, doc: { createElement: canvas } as unknown as Document };
}

test("the 16:9 picture draws the levels a finished day reached: in full, by name or as a count, never dropped", async () => {
  // The drawing file also holds the button's request; drawing needs no server, so the request module is stood in for.
  const { registerHooks } = await import("node:module");
  const hooks = registerHooks({ resolve: (spec, ctx, next) => (spec === "@/lib/queryClient" ? { url: "data:text/javascript,export const apiRequest = null, queryClient = null, isNativeApp = () => false;", shortCircuit: true } : next(spec, ctx)) });
  const { drawShareCard } = await import("../../client/src/lib/shareCardImage");
  hooks.deregister();
  const spec = horizonImageSpec(buildHorizonBoard({ ...inputs("daily"), sample: true }));
  const day = (reached: string, ev: string, tag: string | null) => ({ label: "Mon Dec 21", tag, muted: true, lines: [
    { t: "Closed 7,446", label: "Close", value: "7,446", kind: "main" as const }, { t: "Range 7,442–7,532", label: "Range", value: "7,442–7,532", kind: "main" as const },
    { t: reached, tone: "muted" as const, kind: "sub" as const }, { t: ev, tone: "muted" as const, kind: "event" as const }] });
  const rows = (reached: string, ev: string, tag: string | null = null, halfDayWeek = false) => {
    const { drawn, doc } = fakeDoc();
    const s = structuredClone(spec);
    s.strip.cards = [day(reached, ev, tag), ...Array.from({ length: 4 }, () => ({ label: "Tue Dec 22", lines: [{ t: "Not read", kind: "main" as const }] }))] as any;
    if (halfDayWeek) s.strip.cards[3].tag = "1 PM close"; // its extra row makes every card one row taller
    drawShareCard(s, doc);
    const head = drawn.find((q) => q.t === "MON DEC 21")!;
    return drawn.filter((q) => q.x === head.x && q.y > head.y && q.y < s.height - 34).map((q) => q.t);
  };
  const plan = " (the plan's current levels)";
  for (const ev of ["No event", "8:30 AM ET, Chicago Fed activity"]) for (const tag of [null, "1 PM close"]) {
    const label = `${ev}, ${tag}`;
    const one = rows(`Reached Ceiling${plan}`, ev, tag).join(" ");
    assert.match(one, /Reached Ceiling/, `${label}: ${one}`); assert.match(one, /7,442–7,532/);
    assert.match(rows(`Reached Ceiling, Hold line, Floor${plan}`, ev, tag).join(" "), /Reached (Ceiling, (Hold line|hold), Floor|3 levels)/i, label);
    assert.match(rows(`No plan level reached${plan}`, ev, tag).join(" "), /No (plan )?level reached/, label);
    assert.match(rows("Levels reached not read", ev, tag).join(" "), /not read/, label);
  }
  assert.match(rows(`Reached Ceiling${plan}`, "No event", null, true).join(" "), /Reached Ceiling \((the plan's current levels|levels now)\)/, "with room it says which levels");
});

test("the picture itself: with every name in turn at the price, on a line and off the scale, no pill passes the panel in either format", async () => {
  const { registerHooks } = await import("node:module");
  const hooks = registerHooks({ resolve: (spec, ctx, next) => (spec === "@/lib/queryClient" ? { url: "data:text/javascript,export const apiRequest = null, queryClient = null, isNativeApp = () => false;", shortCircuit: true } : next(spec, ctx)) });
  const { drawShareCard } = await import("../../client/src/lib/shareCardImage");
  hooks.deregister();
  const board = buildHorizonBoard(inputs("daily"));
  if (process.env.SHARE_SPEC_OUT) writeFileSync(process.env.SHARE_SPEC_OUT, JSON.stringify({ card: horizonImageSpec(board, "card"), full: horizonImageSpec(board, "full") }));
  for (const format of ["card", "full"] as const) {
    const spec = horizonImageSpec(board, format), c = spec.chart!;
    for (const name of SHARE_LEVEL_NAMES) {
      const L = (price: number, n = name): ShareLevel => ({ name: n, price, tone: "plain", style: "solid" });
      const span = c.yMax - c.yMin;
      const s = { ...spec, chart: { ...c, levels: [L(c.spot), L(c.spot, "Week pivot"), L(c.spot + span * 0.2), L(c.spot - span * 0.2)], offScale: [L(c.yMax + 50), L(c.yMax + 60, "Hold line"), L(c.yMin - 50)] } };
      const { chart } = drawShareCard(s, interDoc());
      assert.ok(chart!.labels.length >= 4, `${format}: ${name}`);
      for (const b of chart!.labels) assert.ok(b.x + b.w <= chart!.panelRight - 4, `${format}: "${b.text}" ends at ${Math.round(b.x + b.w)}, the panel at ${chart!.panelRight}`);
    }
  }
});
import { SHARE_LEVEL_NAMES, interDoc } from "./helpers-share-names";
import type { ShareLevel } from "../../shared/shareChart";

test("a clip mark keeps clear of the horizon label, and the price lines hold digits of one width", () => {
  const src = readFileSync(new URL("../../client/src/lib/shareCardImage.ts", import.meta.url), "utf8");
  assert.equal(src.match(/titleBox = \{/g)?.length, 2, "both formats give the label's box");
  assert.match(src, /const tagBoxes = \[[^\n]+titleBox \? \[titleBox\] : \[\]/);
  const css = readFileSync(new URL("../../client/src/index.css", import.meta.url), "utf8"), plan = readFileSync(new URL("../../client/src/components/models/GamePlanCard.tsx", import.meta.url), "utf8");
  assert.match(css, /\.bc-even-digits \{\s+font-family: 'Batcave Even Digits', var\(--font-sans\);/);
  assert.match(plan, /<div className="bc-even-digits [^>]+>\s+\{face\.move/);
});

test("0DTE board: a side read from the Signals map is named with that map's time in Details, not Heatseeker's", () => {
  const i = inputs("daily"), iso = i.expiries[0].iso, atMs = etWallToEpochMs("2026-12-14", 10 * 60 + 11);
  const b = buildHorizonBoard({ ...i, plan: { ...i.plan, dealer: { sign: 1, atMs, expiry: iso, why: null, from: "map" } } });
  assert.equal(b.expiries.rows[0].sign, 1);
  assert.match(horizonDetails(b)[cardId("daily", "expiries")].join("\n"), /10:27 AM ET.*; long gamma: moves tend to slow \(the Signals map of this expiry, [^)]*10:11 AM ET[^)]*\)\./);
});
