// Audit of the Majors model's numbers (owner, 2026-12-07: "verify integrity of calcs on how we weigh price
// and what output is shown"). Every figure the card shows is worked out a second time here, by a separate
// calculation that shares no code with shared/coinProjection.ts, from one fixed set of daily bars.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCoinModel, linkTo, linkSummary, readNote, horizonBrief, nearestLevels, mapLevels, usd,
  Z_HALF, Z_80, LINK_MIN_R2, LINK_MAX_LAG_DAYS, READ_OLD_MS, type DailyCandle,
} from "../../shared/coinProjection";

// ---- the fixture: 150 daily bars ending Dec 6, 2026, an unfinished bar for Dec 7, and a weekday-only fund ----
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const END = Date.UTC(2026, 11, 6);
let seed = 20261207;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
/** Roughly bell-shaped, mean zero. */
const noise = () => rnd() + rnd() + rnd() + rnd() - 2;
const BARS: DailyCandle[] = [];
const FUND: Record<string, number> = {};
{
  let p = 52000, f = 500;
  for (let k = 149; k >= 0; k--) {
    const date = iso(END - k * DAY), wd = new Date(END - k * DAY).getUTCDay();
    const m = 0.02 * noise();                       // the fund's move, if it trades that day
    const own = 0.012 * noise();
    const open = p;
    p = p * (1 + own + (wd !== 0 && wd !== 6 ? 1.4 * m : 0));
    if (wd !== 0 && wd !== 6) { f = f * (1 + m); FUND[date] = f; }
    BARS.push({ date, open, high: Math.max(open, p) * (1 + 0.01 * rnd()), low: Math.min(open, p) * (1 - 0.01 * rnd()), close: p, volume: 1000 + k });
  }
}
const LIVE: DailyCandle = { date: "2026-12-07", open: BARS[149].close, high: BARS[149].close * 1.5, low: BARS[149].close * 0.5, close: 48700, volume: 12 };
// 4:04 AM ET on Monday Dec 7, 2026, the moment the owner looked at the card.
const NOW = Date.parse("2026-12-07T09:04:00Z");
const model = (over: Partial<Parameters<typeof buildCoinModel>[0]> = {}) => buildCoinModel({
  coin: "BTC", venue: "Coinbase Exchange", candles: [...BARS, LIVE], market: { symbol: "QQQ", description: "the fund that tracks the Nasdaq 100 index of large US stocks", closes: FUND }, nowMs: NOW, readAtMs: NOW - 30_000, ...over,
});

// ---- the reference calculation ----
/** The normal curve's area to the left of z, by Simpson's rule (no table, no constant). */
function areaLeft(z: number): number {
  const f = (t: number) => Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
  const a = -12, steps = 20000, h = (z - a) / steps;
  let sum = f(a) + f(z);
  for (let k = 1; k < steps; k++) sum += (k % 2 ? 4 : 2) * f(a + k * h);
  return (sum * h) / 3;
}
/** The z that leaves `share` of the curve to its left, by bisection. */
function zFor(share: number): number {
  let lo = -8, hi = 8;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (areaLeft(mid) < share) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const close = (a: number, b: number, rel: number, what: string) => assert.ok(Math.abs(a / b - 1) <= rel, `${what}: ${a} against ${b}`);

test("audit: the one-day size, the four ranges and their dates match a separate calculation", () => {
  const m = model();
  assert.equal(m.state, "ok");
  // Price: the unfinished bar's latest trade, and the header says when it was read.
  assert.equal(m.spot, 48700);
  assert.equal(m.spotIsLive, true);
  assert.match(m.header!, /^BTC \$48,700 on Coinbase Exchange, read 4:03 AM ET, Dec 7, 2026\. A usual day moved it \d\.\d% over the last 60 completed daily closes \(59 changes, Oct 8, 2026 to Dec 6, 2026\)\.$/);
  // Window: the last 60 COMPLETED closes. The unfinished bar (a 50% range on purpose) is in none of the sums.
  const used = BARS.slice(-60);
  assert.equal(m.vol!.closes, 60); assert.equal(m.vol!.changes, 59);
  assert.equal(m.vol!.from, used[0].date); assert.equal(m.vol!.to, "2026-12-06");
  let sq = 0;
  for (let k = 1; k < used.length; k++) { const pct = used[k].close / used[k - 1].close; sq += Math.log(pct) * Math.log(pct); }
  const oneDay = Math.sqrt(sq / 59);
  close(m.vol!.daily, oneDay, 1e-12, "one-day size");
  // Quantiles: the middle 80% leaves a tenth each side and the middle half a quarter, on a normal curve.
  const z80 = zFor(0.9), zHalf = zFor(0.75);
  assert.ok(Math.abs(Z_80 - z80) < 1e-4, `Z_80 ${Z_80} against ${z80}`);
  assert.ok(Math.abs(Z_HALF - zHalf) < 6e-4, `Z_HALF ${Z_HALF} against ${zHalf}`);
  // Horizons: calendar days (the coin trades all seven), scaled by the square root of the day count.
  const days = [1, 7, 30, 90], ends = ["2026-12-08", "2026-12-14", "2027-01-06", "2027-03-07"];
  m.horizons.forEach((h, k) => {
    assert.equal(h.days, days[k]);
    assert.equal(h.date, iso(Date.UTC(2026, 11, 7 + days[k])));
    assert.equal(h.date, ends[k]);
    const size = oneDay * Math.sqrt(days[k]);
    close(h.q90, 48700 * Math.exp(z80 * size), 5e-5, `${days[k]}d top of the middle 80%`);
    close(h.q10, 48700 / Math.exp(z80 * size), 5e-5, `${days[k]}d bottom of the middle 80%`);
    close(h.q75, 48700 * Math.exp(zHalf * size), 5e-4, `${days[k]}d top of the middle half`);
    close(h.q25, 48700 / Math.exp(zHalf * size), 5e-4, `${days[k]}d bottom of the middle half`);
    // No drift: the middle is today's price, and the edges are the same percentage move either way.
    assert.equal(h.q50, 48700);
    close(h.q10 * h.q90, 48700 * 48700, 1e-12, "edges mirror around today's price");
    assert.ok(h.q10 < h.q25 && h.q25 < 48700 && 48700 < h.q75 && h.q75 < h.q90);
  });
  // Time scaling between horizons: the log width grows with the square root of the day count, exactly.
  const width = (k: number) => Math.log(m.horizons[k].q90 / m.horizons[k].q10);
  close(width(1) / width(0), Math.sqrt(7), 1e-12, "week against day");
  close(width(2) / width(0), Math.sqrt(30), 1e-12, "month against day");
  close(width(3) / width(2), Math.sqrt(3), 1e-12, "3 months against month");
  // The card says the middle is today's price, outside the details.
  assert.match(m.caveat, /^Middle is today's price: no direction assumed\./);
});

test("audit: the figures the live card showed at 4:04 AM ET on Dec 7, 2026 agree with each other", () => {
  // Read off the owner's screen. One price and one one-day size must reproduce every one of them.
  const month = { lo: 38018, hi: 62314, q25: 42743, q75: 55426, strong: 51195, weak: 46275 };
  const three = { lo: 31728, hi: 74668, q25: 38864, q75: 60957, strong: 53124, weak: 44595 };
  const spot = Math.sqrt(month.lo * month.hi);
  assert.ok(Math.abs(spot - 48700) < 60, `today's price implied by the month range: ${spot}`);
  close(Math.sqrt(three.lo * three.hi), spot, 2e-5, "the 3-month range has the same middle");
  close(Math.sqrt(month.q25 * month.q75), spot, 2e-5, "so does the month's middle half");
  close(Math.sqrt(month.strong * month.weak), spot, 2e-5, "and the two what-if figures mirror around it");
  const size30 = Math.log(month.hi / month.lo) / (2 * zFor(0.9));
  close(spot * Math.exp(zFor(0.75) * size30), month.q75, 5e-4, "month middle half top");
  close(spot * Math.exp(zFor(0.9) * size30 * Math.sqrt(3)), three.hi, 5e-5, "3-month top is the month's size x root 3");
  close(spot / Math.exp(zFor(0.9) * size30 * Math.sqrt(3)), three.lo, 5e-5, "3-month bottom");
  close(spot * Math.exp(zFor(0.75) * size30 * Math.sqrt(3)), three.q75, 5e-4, "3-month middle half top");
  close(Math.log(three.strong / spot) / Math.log(month.strong / spot), Math.sqrt(3), 2e-3, "the what-if move also grows with root time");
  // The one-day size behind that card: about 3.5% a day.
  assert.ok(Math.abs(size30 / Math.sqrt(30) - 0.0352) < 0.0002);
});

test("audit: calendar days, a market open seven days a week, and the evening when New York and UTC disagree on the date", () => {
  // 8:30 PM ET on Dec 7 is 1:30 AM UTC on Dec 8: the Dec 7 bar has completed, and the horizons still count from Dec 7 in New York.
  const evening = Date.parse("2026-12-08T01:30:00Z");
  const dec7: DailyCandle = { ...LIVE, close: 49000, high: 50000, low: 48000 };
  const dec8: DailyCandle = { date: "2026-12-08", open: 49000, high: 49300, low: 48900, close: 49200, volume: 3 };
  const m = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: [...BARS, dec7, dec8], market: null, nowMs: evening, readAtMs: evening });
  assert.equal(m.spot, 49200);
  assert.equal(m.vol!.to, "2026-12-07");
  assert.deepEqual(m.horizons.map((h) => h.date), ["2026-12-08", "2026-12-14", "2027-01-06", "2027-03-07"]);
  assert.match(m.header!, /read 8:30 PM ET, Dec 7, 2026\./);
  // Weekends are days like any other for the coin: 60 closes span exactly 59 calendar days.
  assert.equal((Date.parse(m.vol!.to) - Date.parse(m.vol!.from)) / DAY, 59);
  assert.equal(m.vol!.missingDays, 0);
});

test("audit: a bar read before midnight UTC and served after it is still unfinished", () => {
  // Read at 23:58 UTC on Dec 7 (the Dec 7 bar is two minutes short), served at 00:03 UTC on Dec 8.
  const readAt = Date.parse("2026-12-07T23:58:00Z"), servedAt = Date.parse("2026-12-08T00:03:00Z");
  const m = buildCoinModel({ coin: "BTC", venue: "Coinbase Exchange", candles: [...BARS, LIVE], market: null, nowMs: servedAt, readAtMs: readAt });
  assert.equal(m.state, "ok");
  assert.equal(m.spotIsLive, true);
  assert.equal(m.vol!.to, "2026-12-06", "the Dec 7 bar is not counted as a completed close");
  assert.ok(m.levels.every((l) => l.price < LIVE.high! && l.price > LIVE.low!), "nor in the highs and lows");
  assert.match(m.header!, /^BTC \$48,700 on Coinbase Exchange, read 6:58 PM ET, Dec 7, 2026\./);
});

test("audit: Bitcoin's bars are cached apart from the coin's; a Bitcoin bar read before midnight UTC is not a completed close in the link", () => {
  // ETH is read at 00:02 UTC on Dec 8 (its Dec 7 bar is complete). Bitcoin's bars are still the 23:57 UTC read, whose Dec 7 bar was unfinished.
  const ethReadAt = Date.parse("2026-12-08T00:02:00Z"), btcReadAt = Date.parse("2026-12-07T23:57:00Z");
  const eth: DailyCandle[] = [...BARS, LIVE].map((c) => ({ ...c, close: c.close / 15, open: (c.open as number) / 15, high: (c.high as number) / 15, low: (c.low as number) / 15 }));
  const ethToday: DailyCandle = { date: "2026-12-08", open: 3200, high: 3210, low: 3190, close: 3205, volume: 1 };
  const m = buildCoinModel({ coin: "ETH", venue: "Coinbase Exchange", candles: [...eth, ethToday], btc: [...BARS, LIVE], btcReadAtMs: btcReadAt, nowMs: ethReadAt, readAtMs: ethReadAt });
  assert.equal(m.vol!.to, "2026-12-07", "ETH's own Dec 7 bar is complete");
  assert.equal(m.link!.toDate, "2026-12-06", "the link stops at Bitcoin's last completed bar");
  // With a Bitcoin read from after midnight the Dec 7 bar counts for both.
  const fresh = buildCoinModel({ coin: "ETH", venue: "Coinbase Exchange", candles: [...eth, ethToday], btc: [...BARS, LIVE], btcReadAtMs: ethReadAt, nowMs: ethReadAt, readAtMs: ethReadAt });
  assert.equal(fresh.link!.toDate, "2026-12-07");
});

test("audit: the highs and lows are the extremes of the last 7, 30 and 90 completed bars, with the day each was set", () => {
  const m = model();
  for (const n of [7, 30, 90]) {
    const bars = BARS.slice(-n);
    const hi = Math.max(...bars.map((b) => b.high as number)), lo = Math.min(...bars.map((b) => b.low as number));
    const H = m.levels.find((l) => l.key === `high${n}`)!, L = m.levels.find((l) => l.key === `low${n}`)!;
    assert.equal(H.price, hi); assert.equal(L.price, lo);
    assert.equal(H.date, bars.find((b) => b.high === hi)!.date); assert.equal(L.date, bars.find((b) => b.low === lo)!.date);
  }
  assert.match(m.levelsNote!, /over the last 7, 30 and 90 completed days through Dec 6, 2026\.$/);
  assert.ok(m.notes.some((n) => n.includes("Today's unfinished day is not counted")));
});

test("audit: the link to QQQ and its what-if figures match a separate calculation, and carry their count", () => {
  const m = model();
  // Shared dates, last 60 of them, changes from one shared date to the next (a weekend is one change).
  const dates = BARS.map((b) => b.date).filter((d) => FUND[d] != null).slice(-60);
  const coin = Object.fromEntries(BARS.map((b) => [b.date, b.close]));
  const xs: number[] = [], ys: number[] = [];
  for (let k = 1; k < dates.length; k++) { xs.push(Math.log(FUND[dates[k]]) - Math.log(FUND[dates[k - 1]])); ys.push(Math.log(coin[dates[k]]) - Math.log(coin[dates[k - 1]])); }
  const n = xs.length;
  const fit = (x: number[], y: number[]) => {
    const N = x.length; let sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
    for (let k = 0; k < N; k++) { sx += x[k]; sy += y[k]; sxy += x[k] * y[k]; sxx += x[k] * x[k]; syy += y[k] * y[k]; }
    const slope = (N * sxy - sx * sy) / (N * sxx - sx * sx);
    const r = (N * sxy - sx * sy) / Math.sqrt((N * sxx - sx * sx) * (N * syy - sy * sy));
    return { slope, r2: r * r, sxx };
  };
  const all = fit(xs, ys), first = fit(xs.slice(0, Math.floor(n / 2)), ys.slice(0, Math.floor(n / 2))), second = fit(xs.slice(Math.floor(n / 2)), ys.slice(Math.floor(n / 2)));
  const link = m.link!;
  assert.equal(link.n, 59); assert.equal(n, 59);
  close(link.slope, all.slope, 1e-9, "slope"); close(link.r2, all.r2, 1e-9, "share explained");
  close(link.halves!.first.slope, first.slope, 1e-9, "first half"); close(link.halves!.second.slope, second.slope, 1e-9, "second half");
  assert.equal(link.halves!.first.n + link.halves!.second.n, 59);
  // The fund's size per CALENDAR day: its squared changes over the days the window spans, weekends included.
  const span = (Date.parse(dates[dates.length - 1]) - Date.parse(dates[0])) / DAY;
  const fundDay = Math.sqrt(all.sxx / span);
  close(link.otherDaily, fundDay, 1e-9, "the fund's one-day size");
  assert.ok(span > 59);
  // This fixture's link is strong and steady, so the lines are drawn; each is the slope times the fund's middle half.
  assert.ok(all.r2 >= LINK_MIN_R2 && first.slope * second.slope > 0);
  assert.equal(link.drawn, true);
  const zHalf = zFor(0.75);
  for (const h of m.horizons) {
    const move = all.slope * zHalf * fundDay * Math.sqrt(h.days);
    close(h.strong!, 48700 * Math.exp(move), 5e-4, `${h.days}d if QQQ ends high`);
    close(h.weak!, 48700 / Math.exp(move), 5e-4, `${h.days}d if QQQ ends low`);
    assert.match(h.pathLine!, / A what-if from 59 daily changes, not a forecast\.$/);
  }
  // The range itself does not use the fund: with no fund at all, the four ranges are the same to the cent.
  const alone = model({ market: null, marketWhy: "QQQ's daily closes could not be read just now" });
  assert.deepEqual(alone.horizons.map((h) => [h.q10, h.q25, h.q50, h.q75, h.q90]), m.horizons.map((h) => [h.q10, h.q25, h.q50, h.q75, h.q90]));
  assert.ok(alone.horizons.every((h) => h.strong == null && h.weak == null));
  // The one line on the card carries the count and both halves.
  assert.match(m.linkShort!, /^Moved about \d\.\dx QQQ over these days\. QQQ's moves line up with about \d+% of its daily movement \(n = 59 changes on days both trade; -?\d\.\dx in the first 29, -?\d\.\dx in the last 30\)\.$/);
  assert.match(link.line, /Measured on each half of that window: .+ QQQ closes at 4:00 PM Eastern and BTC's day ends later \(midnight UTC\), so the measured link may be a little understated\.$/);
});

test("audit: a link that is weak, unsteady or old draws no what-if line and says why with its count", () => {
  const dates = Array.from({ length: 80 }, (_, k) => iso(END - (79 - k) * DAY));
  const series = (change: (k: number) => number, start = 100) => { let p = start; return Object.fromEntries(dates.map((d, k) => { if (k) p *= Math.exp(change(k)); return [d, p]; })); };
  const names = { coin: "ETH", other: "Bitcoin", otherSymbol: "BTC", unit: "days" as const };
  const btc = series((k) => (k % 2 ? 0.02 : -0.02));
  // Steady: the same 1.5x in both halves.
  const steady = linkTo(series((k) => 1.5 * (k % 2 ? 0.02 : -0.02)), btc, names).link!;
  assert.equal(steady.drawn, true); assert.equal(steady.drawnWhy, null);
  // Unsteady: 0.5x in the first half of the window, 2x in the second. The whole-window slope looks fine; the halves do not.
  const cutAt = 80 - 30;
  const flipflop = linkTo(series((k) => (k < cutAt ? 0.5 : 2) * (k % 2 ? 0.02 : -0.02)), btc, names).link!;
  assert.ok(flipflop.r2 > LINK_MIN_R2);
  assert.equal(flipflop.drawn, false);
  assert.equal(flipflop.drawnWhy, "the link did not hold steady: 0.5x in the first 29 changes, 2.0x in the last 30 (n = 59 daily changes)");
  assert.equal(linkSummary(flipflop, "Bitcoin"), "Bitcoin what-if not drawn: the link did not hold steady: 0.5x in the first 29 changes, 2.0x in the last 30 (n = 59 daily changes).");
  // Opposite signs across the halves.
  const turned = linkTo(series((k) => (k < cutAt ? -1 : 1) * (k % 2 ? 0.02 : -0.02)), btc, names).link!;
  assert.equal(turned.drawn, false);
  // Old: the other series stops 6 days before the coin's newest close.
  const stopped = Object.fromEntries(Object.entries(btc).slice(0, 80 - (LINK_MAX_LAG_DAYS + 1)));
  const old = linkTo(series((k) => 1.5 * (k % 2 ? 0.02 : -0.02)), stopped, names);
  assert.equal(old.link, null);
  assert.equal(old.why, "Bitcoin's daily closes stop at Nov 30, 2026, 6 days behind ETH's; too old to tie the two together");
  // A long weekend (4 days behind) is still current.
  assert.ok(linkTo(series((k) => 1.5 * (k % 2 ? 0.02 : -0.02)), Object.fromEntries(Object.entries(btc).slice(0, 76)), names).link);
});

test("audit: an old read or a failed refresh is said with the time of the read; a fresh one says nothing", () => {
  const readAt = Date.parse("2026-12-07T09:04:00Z");
  assert.equal(readNote(readAt, readAt + 60_000, false), null);
  assert.equal(readNote(readAt, readAt + READ_OLD_MS, false), null);
  assert.equal(readNote(readAt, readAt + 22 * 60_000, false), "Old read: 22 minutes old (4:04 AM ET, Dec 7, 2026).");
  assert.equal(readNote(readAt, readAt + 5 * 3_600_000, false), "Old read: 5 hours old (4:04 AM ET, Dec 7, 2026).");
  assert.equal(readNote(readAt, readAt + 60_000, true), "Last refresh failed. Showing the 4:04 AM ET, Dec 7, 2026 read.");
  assert.equal(readNote(null, readAt, true), "Last refresh failed. Showing the last read; its time is unknown.");
  assert.equal(readNote(null, readAt, false), null);
});

test("audit: the one-line read per horizon gives the range and the nearest mark above and below today's price", () => {
  const marks = [{ name: "90-day high", price: 87394 }, { name: "30-day high", price: 76152 }, { name: "7-day high", price: 61435 }, { name: "7-, 30- and 90-day low", price: 40811 }];
  assert.deepEqual(nearestLevels(marks, 48673), { above: marks[2], below: marks[3] });
  assert.equal(horizonBrief({ q10: 38018, q90: 62314, date: "2027-01-06" }, marks, 48673),
    "$38,018 to $62,314 by Jan 6, 2027. Above: 7-day high $61,435, inside the range. Below: 7-, 30- and 90-day low $40,811, inside the range.");
  assert.equal(horizonBrief({ q10: 46500, q90: 50900, date: "2026-12-08" }, marks, 48673),
    "$46,500 to $50,900 by Dec 8, 2026. Above: 7-day high $61,435, outside the range. Below: 7-, 30- and 90-day low $40,811, outside the range.");
  assert.equal(horizonBrief({ q10: 46500, q90: 50900, date: "2026-12-08" }, [], 48673),
    "$46,500 to $50,900 by Dec 8, 2026. No recent high sits above today's price. No recent low sits below today's price.");
  // In the model, each horizon carries its line, built from the merged names.
  const m = model();
  const { above, below } = nearestLevels(mapLevels(m.levels), 48700);
  for (const h of m.horizons) {
    assert.ok(h.brief.startsWith(`${usd(h.q10)} to ${usd(h.q90)} by `));
    if (above) assert.ok(h.brief.includes(`Above: ${above.name} ${usd(above.price)}, `));
    if (below) assert.ok(h.brief.includes(`Below: ${below.name} ${usd(below.price)}, `));
    assert.doesNotMatch(h.brief, /\b(buy|sell|target|will)\b/i);
  }
});
