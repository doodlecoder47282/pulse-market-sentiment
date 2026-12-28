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
import { buildPivotProjection } from "../../server/pivotProjection";
import { bookLines, sessionBanner } from "../../shared/bookLines";
import { PIVOT_WASHOUT_POINTER } from "../../shared/pivotNames";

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
  assert.match(m, /chainSymbol: viewChain\(primarySymbol, h\),/);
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
  assert.match(card, /data-testid="pivot-washout-pointer">\{PIVOT_WASHOUT_POINTER\}</);
  assert.match(PIVOT_WASHOUT_POINTER, /washout check on the Regime tab, which counts past cases/);
  assert.match(src("client/src/components/RegimePanel.tsx"), /<WashoutCard \/>/, "the card it points to is on that tab");
});
