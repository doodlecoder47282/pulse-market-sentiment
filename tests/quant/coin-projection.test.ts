// The Majors model (shared/coinProjection.ts): constructed series whose answers are known.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  usd, pctFrom, addDays, linkSummary, MAJORS_SUBTITLE, cleanCandles, realizedVol, linkTo, recentLevels, mapLevels, macroLines, buildCoinModel, isCoin,
  COINS, VOL_CLOSES, VOL_MIN_CLOSES, LINK_MIN_CHANGES, Z_HALF, Z_80, MACRO_NOTE, MACRO_UNAVAILABLE,
  type DailyCandle, type MacroSeriesIn,
} from "../../shared/coinProjection";
import { parseCoinbaseDailyCandles, DAILY_PRODUCT } from "../../server/sources/cryptoMajors";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
const day = (k: number) => addDays("2026-08-01", k);
// "Now" is 2026-12-07 15:00 UTC (10:00 AM ET), so 2026-12-07 is the unfinished bar and 2026-12-06 the last completed one.
const NOW = Date.parse("2026-12-07T15:00:00Z");
const LAST = 127; // day(127) is 2026-12-06
assert.equal(day(LAST), "2026-12-06");

/** Bars for days first..LAST whose daily log change is given by `change(k)`, ending wherever they end. */
function series(start: number, change: (k: number) => number, first = 0, last = LAST): DailyCandle[] {
  const out: DailyCandle[] = [];
  let p = start;
  for (let k = first; k <= last; k++) {
    if (k > first) p *= Math.exp(change(k));
    out.push({ date: day(k), open: p, high: p * 1.01, low: p * 0.99, close: p, volume: 1000 + k });
  }
  return out;
}
const A = 0.02;
/** Up 2%, down 2% (log), alternating: the size of one day's change is exactly 0.02. */
const flip = (k: number) => (k % 2 ? A : -A);
const closesOf = (bars: DailyCandle[]) => Object.fromEntries(bars.map((c) => [c.date, c.close]));

test("money reads from fifty cents to six figures", () => {
  assert.equal(usd(0.5), "$0.50");
  assert.equal(usd(87.456), "$87.46");
  assert.equal(usd(999.99), "$999.99");
  assert.equal(usd(999.996), "$1,000");
  assert.equal(usd(1000), "$1,000");
  assert.equal(usd(104250.4), "$104,250");
  assert.equal(usd(150000), "$150,000");
  assert.equal(usd(Number.NaN), "n/a");
  assert.equal(pctFrom(103.24, 100), "+3.2%");
  assert.equal(pctFrom(96.76, 100), "-3.2%");
  assert.equal(pctFrom(100.01, 100), "0.0%");
  assert.deepEqual([...COINS], ["BTC", "ETH", "SOL", "LTC"]);
  assert.ok(isCoin("LTC") && !isCoin("DOGE") && !isCoin("btc") && !isCoin(undefined));
});

test("constant swings: the one-day size is the swing itself, over 60 closes and 59 changes", () => {
  const bars = series(100, flip);
  const { vol, why } = realizedVol(bars);
  assert.equal(why, null);
  near(vol!.daily, A);
  assert.equal(vol!.closes, VOL_CLOSES);
  assert.equal(vol!.changes, VOL_CLOSES - 1);
  assert.equal(vol!.to, "2026-12-06");
  assert.equal(vol!.from, addDays("2026-12-06", -59));
  assert.equal(vol!.missingDays, 0);
  // A steady climb still has a size: no average is subtracted, so the range is not sized at zero.
  near(realizedVol(series(100, () => 0.01)).vol!.daily, 0.01);
});

test("too few closes, or closes that never move, are refused with the reason", () => {
  const few = realizedVol(series(100, flip, LAST - (VOL_MIN_CLOSES - 2)));
  assert.equal(few.vol, null);
  assert.equal(few.why, "only 29 completed daily closes came back; at least 30 are needed to size the swings");
  assert.ok(realizedVol(series(100, flip, LAST - (VOL_MIN_CLOSES - 1))).vol, "30 closes are enough");
  const flat = realizedVol(series(100, () => 0));
  assert.equal(flat.vol, null);
  assert.match(flat.why!, /did not move/);
});

test("the four horizons scale by the square root of calendar days, on a log scale around today's price", () => {
  const bars = [...series(100, flip), { date: "2026-12-07", open: 100, high: 121, low: 99, close: 120, volume: 5 }];
  const m = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: bars, market: null, marketWhy: "QQQ's daily closes could not be read just now", nowMs: NOW, readAtMs: NOW - 60_000 });
  assert.equal(m.state, "ok");
  assert.equal(m.spot, 120);
  assert.equal(m.spotIsLive, true);
  assert.deepEqual(m.horizons.map((h) => h.days), [1, 7, 30, 90]);
  assert.deepEqual(m.horizons.map((h) => h.date), ["2026-12-08", "2026-12-14", "2027-01-06", "2027-03-07"]);
  for (const h of m.horizons) {
    const s = A * Math.sqrt(h.days);
    near(h.q75, 120 * Math.exp(Z_HALF * s)); near(h.q25, 120 * Math.exp(-Z_HALF * s));
    near(h.q90, 120 * Math.exp(Z_80 * s)); near(h.q10, 120 * Math.exp(-Z_80 * s));
    assert.equal(h.q50, 120);
    // Symmetric in percentage terms: the two edges multiply back to the square of today's price.
    near(h.q10 * h.q90, 120 * 120, 1e-6);
  }
  assert.ok(m.horizons[3].q90 > m.horizons[2].q90 && m.horizons[2].q90 > m.horizons[1].q90 && m.horizons[1].q90 > m.horizons[0].q90);
  assert.equal(m.horizons[1].summary, "Over the next week, to Dec 14, 2026, BTC's own swings put it between $112.13 and $128.42 (the middle 80%; middle half $115.80 to $124.36).");
  assert.match(m.horizons[0].summary, /^Over the next day, to Dec 8, 2026, /);
  assert.match(m.horizons[2].summary, /^Over the next month \(30 days\), to Jan 6, 2027, /);
  assert.match(m.horizons[3].summary, /^Over the next 3 months \(90 days\), to Mar 7, 2027, /);
  assert.equal(m.header, "BTC $120.00 on Coinbase Exchange, read 9:59 AM ET, Dec 7, 2026. A usual day moved it 2.0% over the last 60 completed daily closes (59 changes, Oct 8, 2026 to Dec 6, 2026).");
  assert.equal(m.caveat, "Middle is today's price: no direction assumed. Ranges come from BTC's recent swings, not option prices, and are not a forecast. Large days come more often than this range allows, so it can break more often than the 1 in 5 it assumes. This desk has not yet counted how often.");
  // The market link was not read: no path is drawn and the reason is given, never a guess.
  assert.equal(m.link, null);
  assert.equal(m.linkWhy, "QQQ's daily closes could not be read just now");
  assert.ok(m.horizons.every((h) => h.strong == null && h.weak == null && h.pathLine == null));
  assert.ok(m.notes.some((n) => n.includes("No \"if the stock market ends high / low\" figure is shown: QQQ's daily closes could not be read just now.")));
  assert.ok(m.notes.some((n) => /^Not graded yet/.test(n)));
});

test("without today's unfinished bar the price is the last completed close, and the header says so", () => {
  const m = buildCoinModel({ coin: "LTC", venue: "Coinbase Exchange", candles: series(80, flip), btc: series(100, flip), nowMs: NOW, readAtMs: NOW });
  assert.equal(m.spotIsLive, false);
  near(m.spot!, series(80, flip)[LAST].close);
  assert.match(m.header!, /^LTC closed at \$\d+\.\d\d on Dec 6, 2026 \(Coinbase Exchange\)\. Today's unfinished bar did not come back\. A usual day moved it 2\.0% /);
});

test("a perfectly linked coin: slope, share explained and count are exact, and the paths follow Bitcoin's own middle half", () => {
  const btc = series(100000, flip);
  const eth = series(4000, (k) => 1.5 * flip(k));
  const { link } = linkTo(closesOf(eth), closesOf(btc), { coin: "ETH", other: "Bitcoin", otherSymbol: "BTC", unit: "days" });
  near(link!.slope, 1.5); near(link!.r2, 1);
  assert.equal(link!.n, 59);
  near(link!.otherDaily, A);
  assert.equal(link!.line, "Over the last 59 daily changes (Oct 8, 2026 to Dec 6, 2026) ETH moved about 1.50% for each 1% in Bitcoin, and Bitcoin accounted for about 100% of ETH's day-to-day movement; the rest was its own. Measured on each half of that window: 1.5x in the first 29 changes, 1.5x in the last 30.");
  const m = buildCoinModel({ coin: "ETH", venue: "Coinbase Exchange", candles: eth, btc, nowMs: NOW, readAtMs: NOW });
  assert.equal(m.linkName, "Bitcoin");
  const spot = m.spot!;
  for (const h of m.horizons) {
    const move = 1.5 * Z_HALF * A * Math.sqrt(h.days);
    near(h.strong!, spot * Math.exp(move), 1e-6); near(h.weak!, spot * Math.exp(-move), 1e-6);
    // A slope of 1.5 on a coin whose own swings are 1.5 times Bitcoin's: the paths land on its own middle half.
    near(h.strong!, h.q75, 1e-6); near(h.weak!, h.q25, 1e-6);
  }
  assert.match(m.horizons[1].pathLine!, /^If Bitcoin ends the week at the top of its own middle half, ETH's usual link puts it near \$[\d,]+ \(\+5\.5%\); at the bottom, near \$[\d,]+ \(-5\.2%\)\. A what-if from 59 daily changes, not a forecast\.$/);
  // A coin that moves against Bitcoin: Bitcoin's strong finish is the coin's low one. The names follow Bitcoin.
  const inv = buildCoinModel({ coin: "SOL", venue: "Coinbase Exchange", candles: series(200, (k) => -flip(k)), btc, nowMs: NOW, readAtMs: NOW });
  near(inv.link!.slope, -1);
  assert.ok(inv.horizons[1].strong! < inv.spot! && inv.horizons[1].weak! > inv.spot!);
});

test("an unlinked coin: the share explained is about zero and is still stated with its count", () => {
  const btc = series(100000, flip);
  // Two days up, two days down: at right angles to Bitcoin's one up, one down.
  const sol = series(200, (k) => (k % 4 < 2 ? 0.03 : -0.03));
  const { link } = linkTo(closesOf(sol), closesOf(btc), { coin: "SOL", other: "Bitcoin", otherSymbol: "BTC", unit: "days" });
  assert.ok(link!.r2 < 0.01, `r2 ${link!.r2}`);
  assert.ok(Math.abs(link!.slope) < 0.1);
  assert.match(link!.line, /Bitcoin accounted for about 0% of SOL's day-to-day movement/);
  const m = buildCoinModel({ coin: "SOL", venue: "Coinbase Exchange", candles: sol, btc, nowMs: NOW, readAtMs: NOW });
  // A link this loose draws no what-if line: the reason is said with its count, and the coin's own range still stands.
  assert.equal(link!.drawn, false);
  assert.match(link!.drawnWhy!, /^Bitcoin's moves lined up with only 0% of SOL's daily movement \(n = 59 daily changes\), too little to draw a line from$/);
  const h = m.horizons[2];
  assert.ok(h.strong == null && h.weak == null && h.pathLine == null && h.q75 / m.spot! - 1 > 0.1);
  assert.equal(m.linkShort, `Bitcoin what-if not drawn: ${link!.drawnWhy}.`);
  assert.ok(m.notes.some((n) => n.startsWith('No "if Bitcoin ends high / low" figure is shown: Bitcoin\'s moves lined up with only 0%')));
});

test("misaligned dates: only dates both series have are used, and too few of them is said, not guessed", () => {
  const btc = series(100000, flip);
  const eth = series(4000, (k) => 2 * flip(k));
  // Bitcoin is missing every third day: a change then runs across the gap for both, so the slope stays exact.
  const gappy = closesOf(btc.filter((_, k) => k % 3 !== 0));
  const g = linkTo(closesOf(eth), gappy, { coin: "ETH", other: "Bitcoin", otherSymbol: "BTC", unit: "days" });
  near(g.link!.slope, 2); near(g.link!.r2, 1);
  assert.equal(g.link!.n, 59);
  // Bitcoin's bars stop 100 days before the coin's start: nothing is shared.
  const apart = linkTo(closesOf(series(4000, flip, 100)), closesOf(series(100000, flip, 0, 60)), { coin: "ETH", other: "Bitcoin", otherSymbol: "BTC", unit: "days" });
  assert.equal(apart.link, null);
  assert.equal(apart.why, `only 0 daily changes could be lined up between ETH and Bitcoin (shared daily closes); at least ${LINK_MIN_CHANGES} are needed`);
  // 30 shared closes are 29 changes: one short.
  const short = linkTo(closesOf(eth.slice(-30)), closesOf(btc), { coin: "ETH", other: "Bitcoin", otherSymbol: "BTC", unit: "days" });
  assert.equal(short.link, null);
  assert.match(short.why!, /^only 29 daily changes could be lined up/);
  assert.ok(linkTo(closesOf(eth.slice(-31)), closesOf(btc), { coin: "ETH", other: "Bitcoin", otherSymbol: "BTC", unit: "days" }).link, "30 changes are enough");
  // In the model: Bitcoin's history missing means no link, no path, and the coin's own range still stands.
  const m = buildCoinModel({ coin: "ETH", venue: "Coinbase Exchange", candles: eth, btc: null, btcWhy: "HTTP 503", nowMs: NOW, readAtMs: NOW });
  assert.equal(m.state, "ok");
  assert.equal(m.link, null);
  assert.equal(m.linkWhy, "Bitcoin's daily history did not come back just now (HTTP 503)");
  assert.ok(m.horizons.every((h) => h.pathLine == null) && m.horizons.length === 4);
});

test("market tie: weekends are skipped by date, the count is the shared sessions, and the market's size is per calendar day", () => {
  // The fund closes on weekdays only and moves 1% up or down a session; Bitcoin trades every day, wanders at the
  // weekend, and by each weekday close has moved exactly half the fund's move.
  const isWeekday = (d: string) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w !== 0 && w !== 6; };
  const fund: Record<string, number> = {};
  const btc: DailyCandle[] = [];
  let f = 500, cum = 0, sessions = 0;
  for (let k = 0; k <= LAST; k++) {
    const d = day(k);
    if (isWeekday(d)) { const r = sessions % 2 ? 0.01 : -0.01; sessions++; f *= Math.exp(r); cum += r; fund[d] = f; }
    const p = 100000 * Math.exp(0.5 * cum + (isWeekday(d) ? 0 : 0.03));
    btc.push({ date: d, open: p, high: p, low: p, close: p, volume: 10 });
  }
  const { link } = linkTo(closesOf(btc), fund, { coin: "BTC", other: "QQQ", otherSymbol: "QQQ", otherIs: "the fund that tracks the Nasdaq 100 index of large US stocks", unit: "sessions" });
  near(link!.slope, 0.5); near(link!.r2, 1);
  assert.equal(link!.n, 59);
  assert.equal(link!.to, "QQQ");
  // 59 session changes of 1% spread over the calendar days from the first shared close to the last.
  const span = (Date.parse(`${link!.toDate}T00:00:00Z`) - Date.parse(`${link!.from}T00:00:00Z`)) / 86_400_000;
  assert.ok(span > 59, "the window spans more calendar days than sessions");
  near(link!.otherDaily, Math.sqrt((59 * 0.01 * 0.01) / span));
  assert.match(link!.line, /^Over the last 59 changes between days on which both have a daily close \(.+, 2026 to Dec 4, 2026; stocks do not trade on weekends\) BTC moved about 0\.50% for each 1% in QQQ \(the fund that tracks the Nasdaq 100 index of large US stocks\), and QQQ accounted for about 100% of BTC's day-to-day movement; the rest was its own\. Measured on each half of that window: 0\.5x in the first 29 changes, 0\.5x in the last 30\. QQQ closes at 4:00 PM Eastern and BTC's day ends later \(midnight UTC\), so the measured link may be a little understated\.$/);
  const m = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: btc, market: { symbol: "QQQ", description: "the fund that tracks the Nasdaq 100 index of large US stocks", closes: fund }, nowMs: NOW, readAtMs: NOW });
  assert.equal(m.linkName, "QQQ");
  const h = m.horizons[2];
  near(h.strong!, m.spot! * Math.exp(0.5 * Z_HALF * link!.otherDaily * Math.sqrt(30)), 1e-6);
  assert.match(h.pathLine!, /^If QQQ ends the month at the top of its own middle half, BTC's usual link puts it near /);
  // Under 30 shared changes the market paths are not shown, and the reason is given.
  const thin = Object.fromEntries(Object.entries(fund).slice(-20));
  const t = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: btc, market: { symbol: "QQQ", description: "x", closes: thin }, nowMs: NOW, readAtMs: NOW });
  assert.equal(t.link, null);
  assert.match(t.linkWhy!, /^only 19 daily changes could be lined up between BTC and QQQ \(days on which both have a close\); at least 30 are needed$/);
  assert.ok(t.horizons.every((x) => x.strong == null));
});

test("levels: the 7, 30 and 90 day highs and lows with the day each was set, shared prices under one map label", () => {
  const bars = series(100, () => 0).map((c, k) => ({ ...c, high: 101, low: 99 }));
  const at = (k: number) => bars[LAST - k];
  at(2).high = 110;            // inside the last 7 days: the 7, 30 and 90 day high
  at(20).low = 90;             // inside the last 30 days only
  at(60).high = 108; at(60).low = 80;
  const { levels, from, skipped } = recentLevels(bars);
  assert.equal(from, "daily highs and lows");
  assert.deepEqual(skipped, []);
  const by = Object.fromEntries(levels.map((l) => [l.key, l]));
  assert.deepEqual([by.high7.price, by.high30.price, by.high90.price], [110, 110, 110]);
  assert.equal(by.high7.date, "2026-12-04");
  assert.deepEqual([by.low7.price, by.low30.price, by.low90.price], [99, 90, 80]);
  assert.equal(by.low30.date, addDays("2026-12-06", -20));
  assert.equal(by.low7.date, "2026-12-06", "a tie goes to the most recent bar");
  assert.equal(by.high7.line, "7-day high: $110.00, set on Dec 4, 2026.");
  assert.deepEqual(mapLevels(levels).map((l) => l.name), ["7-, 30- and 90-day high", "7-day low", "30-day low", "90-day low"]);
  assert.equal(mapLevels(levels.filter((l) => l.days !== 90))[0].name, "7- and 30-day high");
  // Closes only: the levels come from closes and say so; too few bars for a window leaves it out.
  const closesOnly = series(100, flip, LAST - 40).map((c) => ({ ...c, high: null, low: null }));
  const c = recentLevels(closesOnly);
  assert.equal(c.from, "daily closes");
  assert.deepEqual(c.skipped, [90]);
  assert.equal(c.levels.length, 4);
  const m = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: closesOnly, market: null, nowMs: NOW, readAtMs: NOW });
  assert.equal(m.levelsNote, "The highs and lows are from daily closes, over the last 7, 30 and 90 completed days through Dec 6, 2026 (not shown for 90 days: too few bars came back).");
});

test("no history, a stale history or bad rows: unavailable with the reason, and nothing is drawn", () => {
  const none = buildCoinModel({ coin: "SOL", venue: "Coinbase Exchange", candles: null, candlesWhy: "HTTP 429", nowMs: NOW, readAtMs: null });
  assert.equal(none.state, "unavailable");
  assert.equal(none.reason, "SOL's daily history did not come back from Coinbase Exchange just now (HTTP 429)");
  assert.deepEqual([none.spot, none.horizons.length, none.levels.length, none.link], [null, 0, 0, null]);
  const stale = buildCoinModel({ coin: "SOL", venue: "Coinbase Exchange", candles: series(200, flip, 0, LAST - 3), nowMs: NOW, readAtMs: NOW });
  assert.equal(stale.state, "unavailable");
  assert.equal(stale.reason, "the newest completed daily bar for SOL is from Dec 3, 2026, too old to project from");
  // Rows without a positive close or a real date are dropped; a repeated date keeps one bar.
  const bars = cleanCandles([{ date: "2026-12-01", open: 1, high: 1, low: 1, close: 0, volume: 1 }, { date: "nope", open: 1, high: 1, low: 1, close: 5, volume: 1 },
    { date: "2026-12-03", open: 1, high: 1, low: 1, close: 7, volume: 1 }, { date: "2026-12-02", open: 1, high: 1, low: 1, close: 6, volume: 1 }, { date: "2026-12-03", open: 1, high: 1, low: 1, close: 8, volume: 1 }]);
  assert.deepEqual(bars.map((b) => [b.date, b.close]), [["2026-12-02", 6], ["2026-12-03", 8]]);
});

test("macro context: each reading with its date in full and its direction, said to be context and not an input", () => {
  const macro: MacroSeriesIn[] = [
    { id: "DTWEXBGS", label: "Broad dollar index", unit: "index", maxAgeDays: 7, readings: [{ date: "2026-12-04", value: 121.4321 }, { date: "2026-12-03", value: 121.1 }, { date: "2026-12-02", value: 120.9 }] },
    { id: "DGS10", label: "10Y Treasury yield", unit: "%", maxAgeDays: 5, readings: [{ date: "2026-12-04", value: 4.21 }, { date: "2026-12-03", value: 4.3 }, { date: "2026-12-02", value: 4.25 }, { date: "2026-12-01", value: 4.28 }, { date: "2026-11-30", value: 4.33 }, { date: "2026-11-27", value: 9 }] },
    { id: "WALCL", label: "Fed balance sheet", unit: "USD millions", maxAgeDays: 14, readings: [{ date: "2026-11-04", value: 6_612_345 }] },
    { id: "DGS2", label: "2Y Treasury yield", unit: "%", maxAgeDays: 5, readings: [] },
    { id: "CPIAUCSL", label: "Consumer price index", unit: "index", maxAgeDays: 50, readings: [{ date: "2026-10-01", value: 330.5 }, { date: "2026-09-01", value: 330.5 }] },
  ];
  const lines = macroLines(macro, NOW);
  assert.equal(lines[0].text, "Broad dollar index: 121.43, as of Dec 4, 2026, up from 120.90 over the last 3 readings (since Dec 2, 2026).");
  assert.equal(lines[0].state, "ok");
  assert.equal(lines[1].text, "10Y Treasury yield: 4.21%, as of Dec 4, 2026, down from 4.33% over the last 5 readings (since Nov 30, 2026).");
  assert.equal(lines[2].text, "Fed balance sheet: $6.61 trillion, as of Nov 4, 2026, direction not read (one reading only). This reading is older than the series usually runs.");
  assert.equal(lines[2].state, "old");
  assert.equal(lines[3].text, "2Y Treasury yield: not read (no value in the desk's store).");
  assert.equal(lines[3].state, "unavailable");
  assert.equal(lines[4].text, "Consumer price index: 330.50, as of Oct 1, 2026, unchanged over the last 2 readings (330.50 on Sep 1, 2026). This reading is older than the series usually runs.");
  const bars = series(100, flip);
  const m = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: bars, market: null, macro, nowMs: NOW, readAtMs: NOW });
  assert.equal(m.macro.length, 5);
  assert.equal(m.macroNote, MACRO_NOTE);
  assert.match(MACRO_NOTE, /feed neither the ranges nor the what-if lines/);
  // The bands are the same with or without the macro readings: they are context only.
  const bare = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: bars, market: null, macro: null, nowMs: NOW, readAtMs: NOW });
  assert.deepEqual(bare.horizons, m.horizons);
  assert.equal(bare.macroNote, MACRO_UNAVAILABLE);
  // The macro list still comes back when the coin's history does not.
  assert.equal(buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: null, macro, nowMs: NOW, readAtMs: null }).macro.length, 5);
});

test("volume: the last completed day against the 30-day average, or nothing when a bar has no volume", () => {
  const bars = series(100, flip).map((c) => ({ ...c, volume: 2000 }));
  bars[LAST].volume = 3000;
  const m = buildCoinModel({ coin: "LTC", venue: "Coinbase Exchange", candles: bars, btc: series(100, flip), nowMs: NOW, readAtMs: NOW });
  assert.equal(m.volumeLine, "Volume on Coinbase Exchange: 3,000 LTC changed hands on Dec 6, 2026, against an average of 2,033 a day over the last 30 completed days.");
  bars[LAST - 5].volume = null;
  assert.equal(buildCoinModel({ coin: "LTC", venue: "Coinbase Exchange", candles: bars, btc: null, nowMs: NOW, readAtMs: NOW }).volumeLine, null);
});

test("the wording never tells the reader what to do, and every sentence with a rate carries its count", () => {
  const btc = series(100000, flip);
  const m = buildCoinModel({ coin: "ETH", venue: "Coinbase Exchange", candles: series(4000, (k) => 1.2 * flip(k)), btc, nowMs: NOW, readAtMs: NOW });
  const text = [m.header, m.caveat, m.link?.line, m.levelsNote, m.volumeLine, ...m.horizons.flatMap((h) => [h.summary, h.pathLine]), ...m.levels.map((l) => l.line), ...m.notes].join(" ");
  assert.doesNotMatch(text, /\b(buy|sell|long|short|should|enter|exit)\b/i);
  assert.match(m.header!, /60 completed daily closes \(59 changes,/);
  assert.match(m.link!.line, /^Over the last 59 daily changes /);
  assert.ok(m.notes.some((n) => n.includes("not option prices")) && m.notes.some((n) => n.includes("more often than a bell curve allows")));
});

test("Coinbase daily candle rows: [time, low, high, open, close, volume], newest first, to dated bars oldest first", () => {
  const t = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;
  const bars = parseCoinbaseDailyCandles([
    [t("2026-12-07"), 99000, 104000, 100000, 103500, 1234.5],
    [t("2026-12-06"), 98000, 101000, 99500, 100000, 900],
    ["bad", 1, 2, 1, 2, 3],
    [t("2026-12-05"), 97000, 96000, 99000, 99500, 800], // high under low: dropped
    [t("2026-12-04"), 97000, 99900, 98000, 0, 800],     // no close: dropped
    [t("2026-12-03"), 95000, 98500, 96000, 98000, 700],
  ]);
  assert.deepEqual(bars, [
    { date: "2026-12-03", open: 96000, high: 98500, low: 95000, close: 98000, volume: 700 },
    { date: "2026-12-06", open: 99500, high: 101000, low: 98000, close: 100000, volume: 900 },
    { date: "2026-12-07", open: 100000, high: 104000, low: 99000, close: 103500, volume: 1234.5 },
  ]);
  assert.deepEqual(parseCoinbaseDailyCandles({ message: "NotFound" }), []);
  assert.deepEqual(DAILY_PRODUCT, { BTC: "BTC-USD", ETH: "ETH-USD", SOL: "SOL-USD", LTC: "LTC-USD" });
});

test("wiring: the route refuses an unknown coin, the server module only reads, and the tab shows Majors above New coins", () => {
  const routes = readFileSync(new URL("../../server/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /app\.get\("\/api\/crypto\/majors-model"/);
  assert.match(routes, /if \(!isCoin\(coin\)\) return res\.status\(400\)\.json\(\{ error: "unknown_coin", message: `coin must be one of \$\{COINS\.join\(", "\)\}`, allowed: \[\.\.\.COINS\] \}\);/);
  const server = readFileSync(new URL("../../server/coinProjection.ts", import.meta.url), "utf8");
  assert.match(server, /buildCoinModel\(\{/);
  assert.doesNotMatch(server, /sqlite|INSERT|UPDATE /, "nothing is saved here");
  assert.match(server, /if \(isDemoEdition\(\)\) return \{ closes: null, why: /, "simulated stock prices are never tied to a real coin");
  const src = readFileSync(new URL("../../server/sources/cryptoMajors.ts", import.meta.url), "utf8");
  assert.match(src, /https:\/\/api\.exchange\.coinbase\.com\/products\/\$\{DAILY_PRODUCT\[coin\]\}\/candles\?granularity=86400/);
  const panel = readFileSync(new URL("../../client/src/components/CryptoPanel.tsx", import.meta.url), "utf8");
  const majors = panel.indexOf('data-testid="crypto-majors"'), fresh = panel.indexOf('data-testid="crypto-new-coins-heading"');
  assert.ok(majors > 0 && fresh > majors && panel.indexOf("<DeskBrief ") > fresh, "Majors, then the New coins heading, then the scanner");
  assert.ok(panel.indexOf("<CoinProjectionCard />") > majors && panel.indexOf("<CoinProjectionCard />") < fresh);
  const card = readFileSync(new URL("../../client/src/components/CoinProjectionCard.tsx", import.meta.url), "utf8");
  for (const id of ['data-testid="coin-projection"', "data-testid={`coin-projection-coin-${c}`}", "data-testid={`coin-projection-horizon-${h.days}`}", 'data-testid="coin-projection-map"', 'data-testid="coin-projection-link"', 'data-testid="coin-projection-macro"']) assert.ok(card.includes(id), `missing ${id}`);
  assert.match(card, /<QuickDetails id="coin-projection-detail" startClosed /);
  // The phone view keeps the header, one line per horizon, the chart and the one-line link; the lists are behind the tap.
  const detail = card.lastIndexOf('<QuickDetails id="coin-projection-detail"');
  assert.ok(card.indexOf('data-testid="coin-projection-map"') < detail && card.indexOf('data-testid="coin-projection-link"') < detail);
  for (const inside of ['data-testid="coin-projection-levels"', 'data-testid="coin-projection-link-full"', "<MacroList d={d} />\n                <div"]) assert.ok(card.indexOf(inside) > detail, `${inside} is inside the closed details`);
  assert.match(card, /<div className="space-y-1\.5" data-testid="coin-projection-horizons">/);
  assert.ok(card.indexOf('data-testid="coin-projection-horizons"') < card.indexOf("<CoinChart d={d}"), "the one-line reads sit above the chart");
  assert.match(card, /data-no-swipe data-testid="coin-projection-map"/);
  assert.match(card, /<DefineLevel wrap label=\{n\.define\}/);
  assert.doesNotMatch(card, /bull|bear|target/i, "this model has no targets and does not borrow the words");
  assert.match(card, /data-testid="coin-projection-link">\{d\.linkShort\}<\/p>/);
  assert.match(panel, /\{MAJORS_SUBTITLE\}/);
  assert.doesNotMatch(panel, /where each could be/);
  assert.match(card, /role="img"/);
  assert.match(card, /aria-label=\{/);
  assert.doesNotMatch(card, /\b(buy|sell)\b/i);
});

test("the one-line link and the section's subtitle", () => {
  const btcBars = series(100000, flip);
  const card = readFileSync(new URL("../../client/src/components/CoinProjectionCard.tsx", import.meta.url), "utf8");
  assert.equal(linkSummary({ slope: 1.41, r2: 0.617, n: 59 }, "Bitcoin"), "Moved about 1.4x Bitcoin over these days. Bitcoin's moves line up with about 62% of its daily movement (n = 59 daily changes).");
  assert.equal(linkSummary({ slope: 0.5, r2: 0.12, n: 41 }, "QQQ", null, "sessions"), "Moved about 0.5x QQQ over these days. QQQ's moves line up with about 12% of its daily movement (n = 41 changes on days both trade).");
  // In the model, Bitcoin's link to the market fund is counted on days both trade.
  const fund: Record<string, number> = {}; let f = 500;
  btcBars.forEach((c, k) => { const w = new Date(`${c.date}T00:00:00Z`).getUTCDay(); if (w !== 0 && w !== 6) { f *= Math.exp(k % 3 ? 0.01 : -0.012); fund[c.date] = f; } });
  const mk = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: btcBars, market: { symbol: "QQQ", description: "x", closes: fund }, nowMs: NOW, readAtMs: NOW });
  assert.match(mk.linkShort!, /^(Moved about -?\d+\.\dx QQQ over these days\. QQQ's moves line up with about \d+% of its daily movement \(n = 59 changes on days both trade; -?\d+\.\dx in the first 29, -?\d+\.\dx in the last 30\)\.|QQQ what-if not drawn: .+\(n = 59[ )].*)$/);
  assert.match(card, /<QuickDetails id="coin-projection-macro-detail" startClosed /);
  assert.equal((card.match(/id="coin-projection-detail"/g) ?? []).length, 1, "the two details do not share one saved state");
  assert.equal(linkSummary(null, "QQQ", "QQQ's daily closes could not be read just now"), "Link to QQQ: not shown (QQQ's daily closes could not be read just now).");
  assert.equal(linkSummary(null, "Bitcoin"), "Link to Bitcoin: not shown (it could not be measured).");
  const btc = series(100000, flip);
  const m = buildCoinModel({ coin: "ETH", venue: "Coinbase Exchange", candles: series(4000, (k) => 1.5 * flip(k)), btc, nowMs: NOW, readAtMs: NOW });
  assert.equal(m.linkShort, "Moved about 1.5x Bitcoin over these days. Bitcoin's moves line up with about 100% of its daily movement (n = 59 daily changes; 1.5x in the first 29, 1.5x in the last 30).");
  const b = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: btc, market: null, marketWhy: "this demo runs on simulated stock prices, so no link to the real stock market is measured", nowMs: NOW, readAtMs: NOW });
  assert.equal(b.linkShort, "Link to the stock market: not shown (this demo runs on simulated stock prices, so no link to the real stock market is measured).");
  assert.equal(MAJORS_SUBTITLE, "The range each coin's own recent swings give over a day, a week, a month and 3 months.");
  assert.doesNotMatch(MAJORS_SUBTITLE, /could be|will|forecast/i);
});
