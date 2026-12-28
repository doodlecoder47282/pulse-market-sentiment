// C3, M1, X8 and M6 of the master list: the S&P 500's levels on the Chart tab, the Models longer views and the pivot card,
// each from S&P 500 options, and a pivot card with no hand-set score and no oversold line of its own.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { demoChain } from "../../server/demoMarket";
import { addDays, etDate, etWallToEpochMs } from "../../server/exchangeCalendar";
import { buildLevelBook, _clearLevelBook, SESSION_ONLY_REASON } from "../../server/levelBook";
import { createModelsRecord } from "../../server/modelsRecord";
import { pivotLevelsFromChain, spxPivotLevels, _clearPivotLevels } from "../../server/pivotLevels";
import { buildPivotProjection, priorPeriodOhlc } from "../../server/pivotProjection";
import { bookLines, sessionBanner } from "../../shared/bookLines";
import { pivotDetails, pivotFace, PIVOT_TITLE } from "../../shared/pivotFace";
import { PIVOT_WASHOUT_POINTER } from "../../shared/pivotNames";
import { hedgingHere, hedgingSizeLine } from "../../shared/modelPlainWords";
import { flipNear } from "../../shared/flipNear";
import { readModel } from "../../shared/plainReads";
import { todayPlan } from "../../shared/todayPlan";
import { wordCount } from "../../shared/aiContext";
import { buildMMMatrix } from "../../server/mmMatrix";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const DAY = "2026-12-23", T = etWallToEpochMs(DAY, 11 * 60);
const chain = (symbol: string, dte: number): any => ({ ...demoChain({ symbol, contractType: "ALL", strikeCount: 160, fromDate: DAY, toDate: addDays(DAY, dte) }, T), source: "schwab", receivedAtMs: T, asOfMs: T });

const MAP = { expiry: DAY, ceiling: 7475, floor: 7460, turningPoint: 7462, pin: 7475, spot: 7463.5, readAtMs: T, view: "today" as const, atSpot: "long" as const };
const calls: string[] = [];
const deps = (shared: any) => ({
  shared: async (view: string) => { calls.push(`shared ${view}`); return shared; },
  chart: async () => { calls.push("chart"); return { data: null, reason: "x" }; }, heat: async () => { calls.push("heat"); return { data: null, reason: "x" }; },
  offExchange: async () => { calls.push("off"); return { data: null, reason: "x" }; }, exposure: async () => { calls.push("exposure"); return { data: null, reason: "x" }; },
  views: async () => { calls.push("views"); return { month: { data: null, reason: "x" }, quarter: { data: null, reason: "x" } }; }, vix: async () => { calls.push("vix"); return { data: null, reason: "x" }; },
});

test("C3: the S&P 500's chart and strip show the Session set, from one read", async () => {
  calls.length = 0; _clearLevelBook();
  const book = await buildLevelBook("^GSPC", T, deps(MAP) as any, "session");
  assert.deepEqual(calls, ["shared today"], "nothing but the read Signals makes");
  assert.equal(book.sets.find((s) => s.set === "week")!.reason, SESSION_ONLY_REASON);
  assert.deepEqual(bookLines(book, "^GSPC", { bands: false }).map((l) => [l.title, l.price]), [["Ceiling · Close magnet 7,475", 7475], ["Turning point 7,462", 7462], ["Floor 7,460", 7460]]);
  const b = sessionBanner(book, "^GSPC", 7463.54);
  assert.deepEqual(b.pills.map((p) => [p.name, p.value]), [["Ceiling", 7475], ["Close magnet", 7475], ["Turning point", 7462], ["Floor", 7460]]);
  assert.deepEqual([b.state, b.takenAtMs, b.spot, b.reason], ["ok", T, 7463.54, null]);
  assert.equal(sessionBanner(book, "^GSPC", null).spot, 7463.5, "with no candle price the map's own price places the levels");
  // Another ticker's chart never takes them.
  assert.deepEqual([bookLines(book, "SPY", { bands: false }), sessionBanner(book, "SPY", 744).pills], [[], []]);
});

test("C3: a map that was not read, or names no level, says so and draws nothing", async () => {
  const unread = sessionBanner(await buildLevelBook("$SPX", T, deps(null) as any, "session"), "^GSPC", 7463.5);
  assert.deepEqual([unread.state, unread.pills.length], ["not_read", 0]);
  assert.match(unread.reason!, /^Levels not read: the option map was not read/);
  const empty = sessionBanner(await buildLevelBook("$SPX", T, deps({ ...MAP, ceiling: null, floor: null, turningPoint: null, pin: null }) as any, "session"), "^GSPC", 7463.5);
  assert.match(empty.reason!, /^No level named: the map names no level/);
  assert.match(sessionBanner(null, "^GSPC", 7463.5).reason!, /did not answer/);
});

test("C3: the strip's face is under 40 words in every state, and no text sends the reader to SPY", async () => {
  const words = (s: string) => s.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
  for (const m of [MAP, null, { ...MAP, ceiling: null, pin: null }]) {
    const b = sessionBanner(await buildLevelBook("$SPX", T, deps(m) as any, "session"), "^GSPC", 7463.54);
    const face = `Session set · 11:00 AM ET, Dec 23, 2026 ^GSPC · 1D TradingView cannot draw these lines Spot 7463.54 ${b.pills.map((p) => p.name).join(" ")} ${b.reason ?? ""} What these levels are`;
    assert.ok(words(face) <= 40, `${words(face)}: ${face}`);
  }
  for (const f of ["shared/chartLevels.ts", "client/src/components/GammaContextBanner.tsx", "client/src/workspace/panels/PriceChartPanel.tsx"]) assert.doesNotMatch(src(f), /[Ss]witch (the chart )?to SPY/, f);
  const card = src("client/src/components/chart/ChartPriceCard.tsx");
  assert.equal((card.match(/bookLines=\{showGamma \? sessionLines : NO_LINES\}/g) ?? []).length, 2, "both chart engines draw them");
  assert.match(src("client/src/components/chart/chartData.tsx"), /useLevelBook\("\$SPX", isIndex, "session"\)/);
});

test("M1: the pivot card's S&P 500 levels are listed index strikes from its own chain, never SPY's converted", () => {
  const v = pivotLevelsFromChain(chain("$SPX", 45), T);
  assert.deepEqual([v.state, v.callWall, v.putWall, Math.round(v.gammaFlip!), v.readAtMs], ["ok", 7550, 7300, 7464, T]);
  const spy = pivotLevelsFromChain(chain("SPY", 45), T);
  assert.deepEqual([spy.callWall, spy.putWall], [760, 740], "SPY's walls are other levels: 760 and 740 are near 7,622 and 7,421 index points");
});

test("M1: one read answers for five minutes, callers at once share it, and a failed read gives the reason and no level", async () => {
  _clearPivotLevels();
  let reads = 0;
  const ok = async () => { reads++; return chain("$SPX", 45); };
  const [a, b] = await Promise.all([spxPivotLevels(T, ok), spxPivotLevels(T, ok)]);
  assert.equal(a, b);
  await spxPivotLevels(T + 4 * 60_000, ok);
  assert.equal(reads, 1);
  await spxPivotLevels(T + 5 * 60_000, ok);
  assert.equal(reads, 2);
  _clearPivotLevels();
  const bad = await spxPivotLevels(T, async () => ({ error: "schwab_unavailable", source: null, reason: "request budget reached" }) as any);
  assert.deepEqual([bad.state, bad.callWall, bad.putWall, bad.gammaFlip], ["not_read", null, null, null]);
  assert.match(bad.reason!, /not read \(request budget reached\)/);
  _clearPivotLevels();
});

test("M1: Month and 3 Months levels saved on S&P 500 options never join the count of the converted ones", () => {
  const db = new DatabaseSync(":memory:"), now = etWallToEpochMs(DAY, 10 * 60);
  // A table from before the change, with a row in it.
  db.exec("CREATE TABLE models_level_record (view TEXT NOT NULL, end_day TEXT NOT NULL, kind TEXT NOT NULL, price REAL NOT NULL, own INTEGER NOT NULL, side TEXT NOT NULL, day TEXT NOT NULL, saved_ms INTEGER NOT NULL, spot REAL NOT NULL, outcome TEXT, reached_day TEXT, maybe INTEGER NOT NULL DEFAULT 0, why TEXT, PRIMARY KEY (view, end_day, kind, price))");
  db.exec("INSERT INTO models_level_record (view, end_day, kind, price, own, side, day, saved_ms, spot, outcome) VALUES ('monthly', '2026-12-18', 'callWall', 7621.89, 0, 'above', '2026-11-23', 1, 7463, 'reached')");
  const r = createModelsRecord(db), h = { spot: 7463, targetIso: "2027-01-15", chainAsOfMs: now - 1000, levelSource: null, levels: [{ kind: "callWall", price: 7550 }] };
  createModelsRecord(db); // a second start: the column is there already
  assert.equal(r.saveLevels({ session: "live", horizons: { monthly: { ...h, chainSymbol: "$SPX" }, weekly: { ...h, targetIso: "2026-12-24", chainSymbol: "SPY" } } }, now), 2);
  assert.deepEqual(r.rows().map((x: any) => [x.set, x.value, x.outcome]).sort(), [["Month levels, S&P 500 options", 7550, null], ["Month levels", 7621.89, "reached"], ["Week levels", 7550, null]]);
});

test("M1: which chain each view counts, and the day-over-day rows of the two chains are kept apart", () => {
  const m = src("server/models.ts");
  assert.match(m, /chainSymbol: input\.countOnSpy \? "SPY" : viewChain\(primarySymbol, h\),/);
  assert.match(m, /const recalKey = symbol === "\^GSPC" && chainSymbol === "SPX" \? `\$\{horizon\}:SPX` : horizon;/);
  for (const f of ["getPrevTradeDayRecal", "getLatestRecal", "getTodayOpenRecal"]) assert.doesNotMatch(m, new RegExp(`storage\\.${f}\\(symbol, horizon`), f);
  assert.match(m, /horizon: recalKey, capturedAt/);
});

test("X8, M6: a pivot pattern says what the bars did; it has no score and no oversold line, and the card points to the counted read", () => {
  // A long slide: RSI far under 30, the case the old line spoke up in.
  const now = Math.floor(Date.now() / 1000);
  const bars = Array.from({ length: 200 }, (_, i) => { const c = 900 - i * 2; return { t: now - (200 - i) * 86_400, open: c + 1, high: c + 3, low: c - 3, close: c, volume: 1e6 }; });
  const p = buildPivotProjection({ symbol: "SPY", spot: 501, bars, gammaWalls: { callWall: 505, putWall: 495, gammaFlip: 502, zeroGamma: null } });
  for (const x of p.patterns) { assert.deepEqual(Object.keys(x).sort(), ["message", "setup"]); assert.doesNotMatch(x.message, /RSI|oversold|score/i); }
  assert.doesNotMatch(src("server/pivotProjection.ts"), /rsi14|confidence:/);
  const card = src("client/src/components/models/PivotProjection.tsx");
  assert.doesNotMatch(card, /hand-set|\/100|RSI|confidence/);
  assert.match(card, /data-testid="pivot-washout-pointer">\{face\.pointer\}</);
  assert.match(PIVOT_WASHOUT_POINTER, /washout check, Regime tab/);
  assert.match(src("client/src/components/RegimePanel.tsx"), /<WashoutCard \/>/, "the card it points to is on that tab");
});

// ── A period the bars do not cover (December 28, 2026): no range is made up for it ────────────────────────────────
const NOW = etWallToEpochMs("2026-12-28", 11 * 60);
/** Weekday bars from one date to another, each day's range its own. */
const barsFrom = (from: string, to: string) => { const out: any[] = []; for (let d = from, i = 0; d <= to; d = addDays(d, 1), i++) { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); if (w && w < 6) out.push({ t: Math.floor(Date.parse(`${d}T05:00:00Z`) / 1000), open: 700, high: 710 + (i % 5), low: 690 - (i % 7), close: 700 + (i % 3), volume: 1e6 }); } return out; };

test("a prior month or quarter the bars do not cover is not read, with the reason, and gives no level, line or pattern", () => {
  const full = buildPivotProjection({ symbol: "SPY", spot: 701, nowMs: NOW, bars: barsFrom("2026-06-26", "2026-12-28") });
  assert.deepEqual(full.notRead, []);
  assert.deepEqual([full.monthlyPriorOhlc!.h, full.monthlyPriorOhlc!.l], [714, 684]);
  assert.equal(full.levels.filter((l) => /^[MQ]-/.test(l.label)).length, 14);
  // Listed in October: November is whole, the third quarter is not there.
  const young = buildPivotProjection({ symbol: "NEW", spot: 701, nowMs: NOW, bars: barsFrom("2026-10-12", "2026-12-28") });
  assert.deepEqual(young.notRead.map((x) => x.family), ["quarterly"]);
  assert.match(young.notRead[0].reason, /quarter from Jul 1, 2026 to Sep 30, 2026 is not covered: the daily bars start on Oct 12, 2026/);
  assert.equal(young.quarterlyPriorOhlc, null);
  assert.ok(young.levels.some((l) => l.label === "M-PP") && !young.levels.some((l) => l.label.startsWith("Q-")));
  // Listed in mid November: part of a month is not the month's range.
  const newer = buildPivotProjection({ symbol: "NEW", spot: 701, nowMs: NOW, bars: barsFrom("2026-11-12", "2026-12-28") });
  assert.deepEqual([newer.monthlyPriorOhlc, newer.quarterlyPriorOhlc, newer.notRead.map((x) => x.family)], [null, null, ["monthly", "quarterly"]]);
  assert.ok(!newer.levels.some((l) => /^[MQ]-/.test(l.label)) && !newer.patterns.some((p) => /M-PP|[MQ]-/.test(p.message)));
  assert.ok(newer.levels.length > 0, "what the bars do hold still shows");
  // A gap inside the month, first and last sessions there: the review's case (the gap held the month's own high and low).
  const gap = barsFrom("2026-06-26", "2026-12-28"), inGap = (b: any) => { const d = etDate(b.t * 1000); return d >= "2026-11-05" && d <= "2026-11-20"; };
  gap.filter(inGap)[3].high = 790; gap.filter(inGap)[6].low = 610;
  assert.deepEqual([priorPeriodOhlc(gap, "month", NOW).ohlc!.h, priorPeriodOhlc(gap, "month", NOW).ohlc!.l], [790, 610]);
  const holed = gap.filter((b) => !inGap(b));
  assert.match(priorPeriodOhlc(holed, "month", NOW).reason!, /12 of its 20 sessions have no daily bar, the first Nov 5, 2026/);
  assert.equal(priorPeriodOhlc(holed, "quarter", NOW).reason, null, "the third quarter is whole");
  assert.match(priorPeriodOhlc(gap.filter((b) => etDate(b.t * 1000) !== "2026-11-12"), "month", NOW).reason!, /1 of its 20 sessions has no daily bar, the first Nov 12, 2026/);
  // A holiday is not a missing session (Thanksgiving; the sample's own bars leave it out).
  assert.equal(priorPeriodOhlc(gap.filter((b) => etDate(b.t * 1000) !== "2026-11-26"), "month", NOW).reason, null);
  // Bars that stop early, and none at all.
  assert.match(priorPeriodOhlc(barsFrom("2026-06-26", "2026-11-20"), "month", NOW).reason!, /the daily bars end on Nov 20, 2026/);
  assert.match(priorPeriodOhlc([], "quarter", NOW).reason!, /no daily bars were read/);
  // Daily bars are stamped at a midnight (Central, Eastern or UTC): each reads as its own session, so a whole month stays whole.
  for (const hour of [0, 5, 6]) {
    const at = gap.map((b) => ({ ...b, t: Date.parse(`${etDate(b.t * 1000)}T0${hour}:00:00Z`) / 1000 }));
    assert.equal(priorPeriodOhlc(at, "month", NOW).reason, null, `stamped ${hour}:00 UTC`);
  }
  assert.doesNotMatch(src("server/pivotProjection.ts"), /last \* (1\.05|0\.95|1\.1|0\.9)/);
  assert.doesNotMatch(src("server/tickerOutlook.ts"), /PriorOhlc: \{ o: 0/);
});

test("the prior period goes by the New York date, whatever the server's own clock says", () => {
  const bars = barsFrom("2026-06-26", "2026-12-31");
  // 9 PM Eastern on December 31 is already January in UTC: the last finished month is still November.
  const late = priorPeriodOhlc(bars, "month", etWallToEpochMs("2026-12-31", 21 * 60)), nov = priorPeriodOhlc(bars, "month", NOW);
  assert.deepEqual(late.ohlc, nov.ohlc);
});

test("the pivot card's readers follow it: the face, its Details and the Chart tab's outlook say what was not read", () => {
  const newer = buildPivotProjection({ symbol: "NEW", spot: 701, nowMs: NOW, bars: barsFrom("2026-11-12", "2026-12-28") });
  assert.equal(pivotFace({ ...newer, gammaWallsReason: "x" }).notRead, "Monthly, quarterly and option levels not read");
  assert.ok(pivotDetails(newer).some((l) => /^Quarterly pivot, resistance and support: not read, so not drawn\. The quarter from Jul 1, 2026/.test(l)));
  const o = src("client/src/components/TickerOutlookCard.tsx");
  assert.match(o, /data-testid=\{`pivot-not-read-\$\{x\.family\}`\}/);
  assert.match(o, /Levels not read: daily bars missing\./);
});

test("the pivot card's face is 40 words or fewer in every state", () => {
  const codes = ["M-PP", "M-R3", "Q-R3", "Q-S1", "SMA200", "VN2", "callWall", "gammaFlip"];
  const wide = "45-day set · 11:00 AM ET, Dec 23, 2026", buttons = "SPY SPX QQQ IWM", details = "Details";
  let worst = 0;
  for (const label of [null, ...codes]) for (const side of ["above", "below", "at"] as const) for (const notRead of [[], [{ family: "monthly", reason: "x" }, { family: "quarterly", reason: "x" }]] as any[]) for (const gammaWallsReason of [null, "x"]) {
    const f = pivotFace({ levels: label ? [{ label, price: 7434.88, distPct: -0.38, side, tier: "magnet", confluence: 3, stackedWith: [] }] : [], patterns: [], notRead, gammaWallsReason });
    const n = wordCount([PIVOT_TITLE, wide, buttons, f.read, f.notRead ?? "", f.pointer, details].join(" "));
    worst = Math.max(worst, n); assert.ok(n <= 40, `${n}: ${f.read} ${f.notRead}`);
  }
  assert.ok(worst > 25, `the worst state is counted (${worst})`);
});

test("no size word on dollars: the figure, its share of its own chain's total, and whose options", () => {
  assert.equal(hedgingSizeLine({ net: -22.2e9, gross: 2428e9, chain: "$SPX" }), "modelled hedging for a 1% move: -$22.20 billion, 0.9% of all calls and puts counted (S&P 500 options)");
  assert.equal(hedgingSizeLine({ net: 9.5e8, gross: 37.9e9, chain: "SPY" }, true), "modelled hedging for a 1% move: +$950 million, 2.5% of all calls and puts counted (the model's own count of SPY options, which can differ from the map's)", "0DTE and Week, whose levels are the map's");
  assert.equal((src("client/src/components/ModelsPanel.tsx").match(/hedgingSizeLine\(horizon\.hedging, !!horizon\.levelSource\)/g) ?? []).length, 2);
  assert.equal(hedgingSizeLine(null), "modelled hedging for a 1% move: not read");
  assert.equal(hedgingSizeLine({ net: 0, gross: 0, chain: "SPY" }), "modelled hedging for a 1% move: not read");
  const m = src("server/models.ts"), p = src("client/src/components/ModelsPanel.tsx");
  assert.doesNotMatch(m, /"HIGH" \| "MODERATE"|> 5e9/);
  assert.doesNotMatch(p, /"large"|"medium"|horizon\.confidence/);
  assert.match(src("server/masterAlpha.ts"), /countOnSpy: true/);
});

test("the hand-set table's SPY dollar lines stay on 0DTE and Week, whose graded record was built with them; Month goes by the sign", () => {
  const h = (horizon: string, gexTotal: number, zone: string, vannaM = 0, vixDeltaPts = 0): any => ({ horizon, spot: 7463, levels: [{ kind: "callWall", price: 7550 }, { kind: "putWall", price: 7300 }, { kind: "zeroGamma", price: 7400 }], vol: { vix: 16 }, levelSource: null,
    audit: { spot: 7463, asOf: Math.floor(etWallToEpochMs("2026-12-22", 660) / 1000), gexTotal, gammaZone: zone, charmTightening: { rate: 1, chopFlag: false }, termStructureDoD: { vixDeltaPts }, vannaM, vannaBias: "positive", charmZero: null } });
  const row = (...a: Parameters<typeof h>) => buildMMMatrix(h(...a), 21).currentRegime;
  assert.deepEqual([row("daily", 9e8, "y+"), row("weekly", 9e8, "y+"), row("monthly", 9e8, "y+"), row("quarterly", -9e8, "y-")], ["NEUTRAL", "NEUTRAL", "LONG_GAMMA", "SHORT_GAMMA"]);
  assert.deepEqual([row("weekly", 3e9, "y+", 90, 1.5), row("monthly", 3e9, "y+", 90, 1.5), row("monthly", 3e9, "y+", 90, 0.5)], ["LONG_GAMMA", "VANNA_DRIVEN", "LONG_GAMMA"]);
  assert.equal(row("monthly", 3e9, "y?"), "NEUTRAL", "a total that was not read is no side");
});

test("how near the flip is: the level, the side it is on and the distance, or that it was not read", () => {
  assert.equal(flipNear(7463.54, 7467.61), "that changes above 7,468, 4 points away", "counted between the two prices as printed: 7,464 and 7,468");
  assert.equal(flipNear(7463.54, 7462), "that changes below 7,462, 2 points away");
  assert.equal(flipNear(7463.54, 7462.6), "that changes below 7,463, 1 point away");
  assert.equal(flipNear(7463.54, 7463.9), "that changes above 7,464, less than a point away");
  assert.equal(flipNear(7463.54, 7463.54), "that changes at 7,464, the price now");
  assert.equal(flipNear(744.21, 743.86), "that changes below 743.86, 0.35 points away", "a fund in cents");
  for (const none of [null, undefined, NaN, 0]) assert.equal(flipNear(7463.54, none), "the turning point, where that changes, was not read");
  assert.match(flipNear(null, 7467.61), /^that changes at 7,468; the price was not read/);
});

test("the four Models views and the Signals sentences never say calming or adding without how near that changes", () => {
  for (const zone of ["y+", "y-"]) for (const turn of [7467.61, 7462, null]) {
    const near = flipNear(7463.54, turn);
    assert.ok(readModel({ spot: 7463.54, zeroGamma: turn, callWall: null, putWall: null, gammaZone: zone }).answer.endsWith(`here; ${near}.`));
    assert.ok(hedgingHere(zone, 7463.54, turn).endsWith(`; ${near}`));
  }
  assert.equal(hedgingHere("y?", 7463.54, 7467.61), "hedging side not read", "no side, no distance to a change of side");
  const p = src("client/src/components/ModelsPanel.tsx");
  assert.doesNotMatch(p, /hedgingWords\(|hedging (damps|amplifies|calms|adds to) moves(?!; below)/, "no bare sentence is left on the panel");
  assert.equal((p.match(/hedgingHere\(/g) ?? []).length, 4);
  const today = (o: object) => todayPlan({ symbol: "$SPX", spot: 7463.54, sessionState: "intraday", dataState: "ok", atSpot: "long", straddle: 36, low: 7427, high: 7500, above: 7475, below: 7460, flip: 7462, ...o } as any).headline;
  assert.match(today({}), /^Smaller swings are the setup today: [^.]+\. That changes below 7,462, 2 points away\. Options are priced/);
  assert.match(today({ weekExpiryLabel: "Thu Dec 24", atSpot: "short", flip: 7467 }), /\(bigger swings in this model\)\. That changes above 7,467, 3 points away\./);
  assert.match(today({ flip: null }), /\. The turning point, where that changes, was not read\./);
  assert.doesNotMatch(today({ atSpot: "indeterminate" }), /changes (above|below)|was not read/);
});

test("the other cards that name the hedging side say how near it changes, outside a face already at its words", () => {
  const has = (f: string, re: RegExp) => assert.match(src(`client/src/components/${f}.tsx`), re, f);
  has("OdteForward", /flipNear\(data\.spot, levels\.gammaFlip\)/);
  has("TickerScanCard", /flipNear\(d\.structure\.spot, d\.structure\.gammaFlip\)/);
  has("TickerOutlookCard", /data-testid="outlook-flip-near"/);
  has("GammaContextBanner", /data-testid="gamma-banner-flip-near"/);
});
