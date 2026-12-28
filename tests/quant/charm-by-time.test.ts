// Time-decay hedging by hour (master list V21): the figures against a second calculation, the hours, and the words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { charmByTime, type CharmContract } from "../../server/charmByTime";
import { CHARM_LIMITS, CHARM_WHAT, charmBasis, charmMarks, charmMoney, charmNoLine, charmPeak, charmShortLine, charmState, charmWindowLines, type CharmByTime } from "../../shared/charmByTime";
import { contractExposure } from "../../server/greekExposure";
import { etWallToEpochMs, sessionCloseMs, sessionOpenMs } from "../../shared/exchangeCalendar";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { etTime } from "../../shared/etTime";

const DAY = "2026-12-28", S = 7200, R = 0.05, Q = 0.013, YEAR_MS = 525_600 * 60_000;
const open = sessionOpenMs(DAY)!, close = sessionCloseMs(DAY)!;
const at = (m: number) => etWallToEpochMs(DAY, m);
const chain = (now: number, end = close): CharmContract[] => {
  const T = (end - now) / YEAR_MS, out: CharmContract[] = [];
  for (let k = 7100; k <= 7300; k += 25) { out.push({ strike: k, side: "C", weight: 900 + (k - 7100) * 4, sigma: 0.14, T }); out.push({ strike: k, side: "P", weight: 2100 - (k - 7100) * 5, sigma: 0.16, T }); }
  return out;
};
const run = (now: number, contracts = chain(now)) => charmByTime({ spot: S, contracts, day: DAY, pricedMs: now, openMs: open, closeMs: close, r: R, q: Q });

/** The second calculation: the textbook charm (Haug 2007, 2.3, with carry) integrated over the stretch, no delta used. */
function integrated(c: CharmContract, fromT: number, toT: number): number {
  const rate = (T: number) => {
    const v = c.sigma * Math.sqrt(T), d1 = (Math.log(S / c.strike) + (R - Q + c.sigma ** 2 / 2) * T) / v, d2 = d1 - v;
    const pdf = Math.exp(-d1 * d1 / 2) / Math.sqrt(2 * Math.PI);
    const cdf = (x: number) => { let s = 0; const n = 4000, a = -9, h = (x - a) / n; for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.exp(-((a + i * h) ** 2) / 2); return s * h / 3 / Math.sqrt(2 * Math.PI); };
    const drift = pdf * ((R - Q) / (c.sigma * Math.sqrt(T)) - d2 / (2 * T));
    const nd = c.side === "C" ? cdf(d1) : cdf(d1) - 1;
    return Math.exp(-Q * T) * (Q * nd - drift); // dDelta per year of time passing
  };
  const n = 400, h = (fromT - toT) / n; let s = 0;
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * rate(toT + i * h);
  return s * h / 3;
}

test("each hour's hedging agrees with a second calculation that never uses delta", () => {
  const now = at(10 * 60 + 20), cs = chain(now), r = run(now, cs)!;
  // The last stretch ends at settlement, where the rate has no finite value; it is covered by the sum below.
  for (const w of r.windows.slice(0, -1)) {
    const want = -cs.reduce((a, c) => a + (c.side === "C" ? 1 : -1) * c.weight * 100 * S * integrated(c, c.T - (w.fromMs - now) / YEAR_MS, c.T - (w.toMs - now) / YEAR_MS), 0);
    assert.ok(Math.abs(w.flow - want) <= Math.max(2e4, Math.abs(want) * 1e-4), `${etTime(w.fromMs)}: ${w.flow} against ${Math.round(want)}`);
  }
});

test("the hours join end to end, and their sum is the map's own charm to settlement", () => {
  const now = at(10 * 60 + 20), cs = chain(now), r = run(now, cs)!;
  assert.equal(r.windows[0].fromMs, now); assert.equal(r.windows.at(-1)!.toMs, close);
  for (let i = 1; i < r.windows.length; i++) assert.equal(r.windows[i].fromMs, r.windows[i - 1].toMs);
  assert.ok(Math.abs(r.windows.reduce((a, w) => a + w.flow, 0) - r.total) <= r.windows.length);
  const map = -cs.reduce((a, c) => a + (c.side === "C" ? 1 : -1) * contractExposure({ spot: S, strike: c.strike, sigma: c.sigma, T: c.T, contracts: c.weight, r: R, q: Q, type: c.side }).charmPerDay, 0);
  assert.ok(Math.abs(r.total - map) <= 2, `${r.total} against ${map}`);
});

test("the sign: calls above the price lose delta, so dealers long them hedge up; calls below gain it, so the hedge is down", () => {
  const now = at(12 * 60), T = (close - now) / YEAR_MS, one = (strike: number, side: "C" | "P") => run(now, [{ strike, side, weight: 1000, sigma: 0.15, T }])!.total;
  assert.ok(one(7240, "C") > 0); assert.ok(one(7160, "C") < 0);
  // Short puts: below the price their delta fades toward zero, so the dealers' positive delta shrinks and the hedge is up.
  assert.ok(one(7160, "P") > 0); assert.ok(one(7240, "P") < 0);
  // Twice the contracts, twice the figure.
  const a = run(now, [{ strike: 7240, side: "C", weight: 1000, sigma: 0.15, T }])!.total, b = run(now, [{ strike: 7240, side: "C", weight: 2000, sigma: 0.15, T }])!.total;
  assert.ok(Math.abs(b - 2 * a) <= 1);
});

test("the hours: whole Eastern hours, a short first stretch joins the next, from the open before the open, an early close, and none left", () => {
  const names = (m: number[]) => m.map(etTime);
  assert.deepEqual(names(charmMarks(at(10 * 60 + 20), close)), ["10:20 AM", "11:00 AM", "12:00 PM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM"]);
  assert.deepEqual(names(charmMarks(at(10 * 60 + 50), close)).slice(0, 2), ["10:50 AM", "12:00 PM"]);
  assert.deepEqual(names(charmMarks(at(15 * 60 + 40), close)), ["3:40 PM", "4:00 PM"]);
  assert.deepEqual(charmMarks(close, close), []);
  assert.equal(run(at(8 * 60))!.windows[0].fromMs, open, "before the open the hours start at the open");
  const half = "2026-12-24", hc = sessionCloseMs(half)!;
  assert.equal(names(charmMarks(etWallToEpochMs(half, 600), hc)).at(-1), "1:00 PM");
  assert.equal(run(close, chain(close - 60_000)), null);
});

test("what is not counted: far strikes, no weight, settled contracts; a missing volatility is left out and said", () => {
  const now = at(12 * 60), T = (close - now) / YEAR_MS, good: CharmContract = { strike: 7225, side: "C", weight: 500, sigma: 0.15, T };
  const r = run(now, [good, { ...good, strike: 7600 }, { ...good, weight: 0 }, { ...good, T: 0 }, { ...good, strike: 7150, sigma: 0 }])!;
  assert.deepEqual([r.counted, r.leftOut], [1, 1]);
  assert.equal(r.total, run(now, [good])!.total);
  assert.match(charmBasis(r), /^Counted on 1 contract lines within 3% of the price.*; 1 left out for want of a usable volatility\.$/);
  assert.equal(run(now, [{ ...good, sigma: 0 }]), null);
  assert.equal(charmByTime({ spot: S, contracts: [good], day: DAY, pricedMs: now, openMs: null, closeMs: null, r: R, q: Q }), null);
});

test("the words: one line with the way, the size and the largest hour; hours, meaning and limits behind the tap", () => {
  const w = (a: number, b: number, flow: number) => ({ fromMs: at(a * 60), toMs: at(b * 60), flow });
  const c: CharmByTime = { day: DAY, windows: [w(13, 14, 100e6), w(14, 15, 300e6), w(15, 16, 800e6)], total: 1.2e9, counted: 120, leftOut: 0 };
  assert.equal(charmShortLine(c), "Time-decay hedging leans up $1.2B to the close, most 3:00 PM to 4:00 PM ET");
  assert.equal(charmShortLine({ ...c, windows: [w(14, 15, 700e6), w(15, 16, -900e6)], total: -200e6 }), "Time-decay hedging leans down $200M to the close, most 3:00 PM to 4:00 PM ET");
  assert.equal(charmShortLine({ ...c, windows: [w(13, 14, 600e6), w(14, 15, 500e6), w(15, 16, -900e6)], total: 200e6 }), "Time-decay hedging leans up $200M to the close, largest hour down 3:00 PM to 4:00 PM ET");
  assert.equal(charmShortLine({ ...c, windows: [w(15, 16, 200)], total: 200 }), "Time-decay hedging: under $1M to the close");
  assert.equal(charmShortLine(null), "Time-decay hedging: not read");
  assert.deepEqual(charmWindowLines(c), ["1:00 PM to 2:00 PM: up $100M", "2:00 PM to 3:00 PM: up $300M", "3:00 PM to 4:00 PM: up $800M"]);
  assert.equal(charmPeak(c)!.flow, 800e6);
  assert.deepEqual([999.6e6, 1.25e9, 4e6, 10].map(charmMoney), ["$1.0B", "$1.3B", "$4M", "under $1M"]);
  for (const t of [charmShortLine(c), ...charmWindowLines(c), CHARM_WHAT, CHARM_LIMITS, charmBasis(c)]) assert.doesNotMatch(t, /\b(buy\w*|sell\w*|take\w*|will|target\w*|bias\w*)\b/i, t);
  assert.ok(wordCount(`${charmShortLine({ ...c, windows: [w(15, 16, -900e6)], total: 200e6 })} for Dec 28, 2026 not current read 3:59 PM ET Details`) <= CARD_WORD_BUDGET);
  assert.match(CHARM_LIMITS, /not measured flow and not a forecast/);
});

test("wiring: the map carries it only when priced, and the Signals line makes no request of its own", () => {
  const read = (f: string) => readFileSync(f, "utf8");
  assert.match(read("server/odteForward.ts"), /charmByTime: gexValid \? charmByTime\(\{ spot, contracts: charmContracts, day: expiryDate, pricedMs: pricingMs,/);
  assert.match(read("shared/odteMap.ts"), /charmByTime: gexOk \? f\.charmByTime \?\? null : null,/);
  const card = read("client/src/components/CharmLineCard.tsx");
  assert.match(card, /useOdteMapRead<OdteMap>\("\$SPX"/); assert.doesNotMatch(card, /useQuery|apiRequest/);
  assert.doesNotMatch(card, /return null/, "it always says something");
  assert.match(card, /charmState\(m, q\.isError, now,/); assert.match(card, /data-testid="today-charm-why"/);
  assert.match(read("client/src/pages/dashboard.tsx"), /const SIGNALS_AI_EXPECTED = \[\n  \{ id: "today-charm", title: "Time-decay hedging by hour"/);
  assert.match(read("client/src/pages/dashboard.tsx"), /<CharmLineCard active=\{activeTab === "signals"\} \/>/);
});

test("no hours to show: a failed map, an unpriced one, an older server and a finished session each say which", () => {
  const noon = at(12 * 60), c = run(noon)!, map = { expiry: DAY, dataState: "ok", charmByTime: c };
  assert.equal(charmState(map, false, noon).kind, "ok");
  assert.equal(charmState(undefined, false, noon).kind, "reading");
  const why = (m: Parameters<typeof charmState>[0], failed = false, w: string | null = null) => { const s = charmState(m, failed, noon, w); assert.equal(s.kind, "not-read"); return s.kind === "not-read" ? s.reason : ""; };
  assert.equal(why(undefined, true), "the 0DTE map could not be read");
  assert.equal(why(null, true, "Schwab is not connected"), "the 0DTE map could not be read (Schwab is not connected)");
  assert.match(why({ ...map, dataState: "no_gex", charmByTime: null }), /not priced/);
  assert.match(why({ expiry: DAY, dataState: "ok" }), /server does not send/);
  assert.match(why({ ...map, charmByTime: null }), /no contract near the price/);
  // After the close no hour is left, whether or not the last map still carries that session's hours; they stay for the tap.
  const after = charmState(map, false, close), unpriced = charmState({ ...map, dataState: "no_gex", charmByTime: null }, false, close);
  assert.deepEqual([after.kind, unpriced.kind], ["no-hours", "no-hours"]);
  assert.equal(after.kind === "no-hours" ? after.hours : null, c);
  assert.equal(charmNoLine({ kind: "no-hours", day: DAY, hours: null }), "Time-decay hedging: no session hours left on Dec 28, 2026");
  assert.equal(charmNoLine({ kind: "not-read", reason: "x" }), "Time-decay hedging: not read");
  for (const m of [undefined, { ...map, dataState: "no_gex", charmByTime: null }, { ...map, charmByTime: null }]) assert.ok(wordCount(`Time-decay hedging: not read ${why(m, true)} Details`) <= CARD_WORD_BUDGET);
});

test("read before the open or the evening before: the sum runs from the open, and the expiry is named by its date", () => {
  const eve = etWallToEpochMs("2026-12-27", 20 * 60), c = run(eve, chain(eve))!;
  assert.equal(c.windows[0].fromMs, open);
  assert.match(charmShortLine(c), /^Time-decay hedging leans (up|down) \$\S+ from the open to the close, /);
  assert.match(charmShortLine(run(at(12 * 60))!), / to the close, /); assert.doesNotMatch(charmShortLine(run(at(12 * 60))!), /from the open/);
  assert.match(charmBasis(c), /the Dec 28, 2026 expiry only/); assert.doesNotMatch(charmBasis(c), /today/);
});
