// The Outlook tab leads with the read and its if-then path (O2), says what each coming expiry removes only from open
// interest it read (O5), answers a finger on the picture (R-O6), and holds the prior quarter and year (R-O7).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_WORD_BUDGET, wordCount } from "../../shared/aiContext";
import { expiryRemovals, leadText, outlookLead, removalFace, removalLine, spanEnd, REMOVAL_MEANS, REMOVAL_NOT_READ } from "../../shared/outlookLead";
import type { ExpiryRow } from "../../shared/outlook";
import { buildRangeChart } from "../../shared/rangeChart";
import { rangeHit, rangeHitWords, rangeKeep, rangeStep, HIT_HINT } from "../../shared/rangeHit";
import { longPeriodRead, longPeriods, longSpan, LONG_NOTE } from "../../shared/longBarLevels";
import { tradingDaysBetween, floorPivots } from "../../shared/floorPivots";
import { sessionCloseMs } from "../../shared/exchangeCalendar";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
/** The most words the header shows beside the lead: the last session's chain on another day, and a board with no quote. */
const USED_MAX = 25;
const BANNED = /\b(buy|sell|take|will|target|bias)\w*\b/i;
const L = (side: "above" | "below" | "at", price: number, short: string, spot = 7486) => ({ side, price, distPts: price - spot, short });
const FULL = [L("above", 7541, "prior-week high"), L("above", 7500, "wall above"), L("below", 7460, "magnet below"), L("below", 7431, "prior-day low")];

test("O2: the read names the two levels the price sits between; the path names the next one past each", () => {
  const l = outlookLead(FULL);
  assert.equal(l.read, "Between floor 7,460 and ceiling 7,500.");
  assert.deepEqual(l.paths.map((p) => [p.dir, p.when, p.then.replace(/^.* (\S+) is next$/, "$1")]), [["up", "If it closes above 7,500", "7,541"], ["down", "If it closes below 7,460", "7,431"]]);
  assert.doesNotMatch(leadText(l), BANNED); assert.doesNotMatch(leadText(l), /likely|expect|should|heads? (to|for)/i, "no forecast");
  // One side only, one level only, a level at the price, none, and a read that failed.
  assert.match(outlookLead(FULL.slice(0, 2)).read, /^Under ceiling 7,500, with no mapped level below\.$/);
  assert.match(outlookLead([FULL[1], FULL[2]]).paths[0].then, /^none mapped past it$/);
  assert.match(outlookLead([L("at", 7486, "gamma flip")]).read, /^On turning point 7,486/);
  assert.equal(outlookLead([]).read, "No mapped level near the price.");
  assert.deepEqual(outlookLead(FULL, 0, "No read: no SPX price.").paths, []);
});

test("O2: where the nearest lines hold one level on a side, the next comes from the tab's other levels before the path says there is none", () => {
  const near = [L("above", 7500, "wall above"), L("below", 7460, "magnet below"), L("below", 7431, "prior-day low")];
  const far = [L("above", 7502, "prior-day high"), L("above", 7700, "prior-year high"), L("above", 7620, "prior-quarter high"), L("below", 7100, "prior-quarter low")];
  const l = outlookLead(near, 0, null, far);
  assert.equal(l.paths[0].then, "prior-quarter high 7,620 is next", "past the nearest line, not on it");
  assert.match(l.paths[1].then, /7,431 is next$/, "a nearest line always comes first");
  assert.match(outlookLead([], 0, null, far).read, /7,502, with no mapped level|and prior-day high 7,502\./);
});

test("O2: the next level is the nearest of all the lists together, and a list that was not read is never 'no level'", () => {
  // The review's case: two lines drawn, and a nearer one on the longer list between them.
  const l = outlookLead([L("above", 7500, "wall above"), L("above", 7700, "prior-month high")], 0, null, [L("above", 7600, "prior-quarter high")]);
  assert.equal(l.paths[0].then, "prior-quarter high 7,600 is next");
  // Nearer than every drawn line: it is the first; on a drawn line: the line keeps its own name.
  assert.match(outlookLead([L("above", 7541, "prior-week high")], 0, null, [L("above", 7500, "prior-year high")]).paths[0].when, /7,500$/);
  assert.match(outlookLead([L("above", 7503, "wall above")], 0, null, [L("above", 7500, "prior-year high"), L("above", 7900, "prior-quarter high")]).read, /ceiling 7,503/);
  const one = [L("above", 7500, "wall above")];
  for (const [missing, then, read] of [["not read", "next level not read", /not all read/], ["reading", "reading the next level", /reading the levels below/]] as const) {
    const m = outlookLead(one, 0, null, [], missing);
    assert.equal(m.paths[0].then, then); assert.match(m.read, read); assert.doesNotMatch(leadText(m), /no level|no mapped|no other/i);
    assert.match(outlookLead(FULL, 0, null, [], missing).paths[0].then, / is next of those read$/);
    for (const ls of [[], [L("at", 7486, "gamma flip")]]) assert.doesNotMatch(outlookLead(ls, 0, null, [], missing).read, /\bno\b/i);
    for (const used of [14, 20, USED_MAX]) for (const ls of [FULL, one, FULL.slice(1, 3), []]) { const w = outlookLead(ls, used, null, [], missing); assert.ok(used + w.words <= CARD_WORD_BUDGET, `${used} + ${w.words}: ${leadText(w)}`); if (ls === FULL) assert.match(leadText(w), /of those read/); }
  }
  // A hole in the prior year's bars alone: "no level" is not said, and the levels that were read keep their names.
  assert.equal(outlookLead(one, 0, null, [], null, "not read").paths[0].then, "next level not read");
// It can hold the nearest level, so whatever is named as next is "of those read", with the names kept.
  for (const used of [0, 10, 19, 25]) {
    const l = outlookLead(FULL, used, null, [], null, "not read"), text = leadText(l);
    assert.match(text, /of those read/, `${used} words used: ${text}`);
    assert.ok(used + l.words <= 40 || used > 20, text);
  }
  assert.match(outlookLead(FULL, 19, null, [], null, "not read").read, /floor 7,460 and ceiling 7,500/);
  // The reviewer's case: 7,600 is the prior quarter's high. Not read, 7,700 is only the next of those read.
  const near = [{ side: "above" as const, price: 7500, distPts: 14, short: "ceiling" }, { side: "above" as const, price: 7700, distPts: 214, short: "prior-month high" }, { side: "below" as const, price: 7460, distPts: -26, short: "floor" }];
  const q = { side: "above" as const, price: 7600, distPts: 114, short: "prior-quarter high" };
  assert.match(outlookLead(near, 0, null, [q]).paths[0].then, /7,600 is next$/);
  assert.match(outlookLead(near, 0, null, [], null, "not read").paths[0].then, /7,700 is next of those read$/);
  const d = read("client/src/components/outlook/outlookData.tsx");
  assert.match(d, /levelsFailed = board\.isError \|\| collar\.isError \|\| bars\.isError/); assert.match(d, /\], levelsMissing, longHole \? "not read" : null\);/);
});

test("O2: a weekend, a quote that was not read and one level a side still fit: 40 words at the most", () => {
  assert.equal(wordCount("Outlook · SPX last session · option chain 2d 3h not a forecast read 4:00 PM ET on Dec 24, 2026 SPX board quote not read Details Copy for AI"), USED_MAX);
  for (const ls of [FULL, FULL.slice(1, 3), FULL.slice(0, 2), FULL.slice(2), [FULL[1]], [FULL[2]], []]) { const l = outlookLead(ls, USED_MAX); assert.ok(USED_MAX + l.words <= CARD_WORD_BUDGET, `${USED_MAX} + ${l.words}: ${leadText(l)}`); }
});

test("a row of the list: a mouse's click keeps it lit, and only a finger lets go by tapping again", () => {
  const c = read("client/src/components/outlook/OutlookCards.tsx");
  assert.match(c, /onPointerDown=\{\(e\) => \{ touched\.current = e\.pointerType !== "mouse"; \}\}/); assert.match(c, /touched\.current && v === at \? null : at/);
});

test("O2: the header stays inside 40 words whatever its chips hold and whatever the levels are called", () => {
  const long = ["resistance from yesterday's pivot (R1)", "straddle high", "straddle low", "max pain, Dec 24 expiry", "prior-month close", "collar short call"];
  for (const a of long) for (const b of long) for (const used of [8, 14, 20, 26]) {
    const l = outlookLead([L("above", 7500, a), L("above", 7541, b), L("below", 7460, b), L("below", 7431, a)], used);
    assert.ok(used + l.words <= CARD_WORD_BUDGET, `${used} + ${l.words}: ${leadText(l)}`);
    assert.equal(l.paths.length, 2, "the path is never the part that goes");
    assert.match(l.read, /7,460 and .*7,500/);
  }
  const cards = read("client/src/components/outlook/OutlookCards.tsx"), head = cards.slice(cards.indexOf('data-card="outlook-header"'), cards.indexOf('<CardDetails id="outlook-header"'));
  assert.ok(head.indexOf('data-testid="outlook-lead"') > 0 && head.indexOf('data-testid="outlook-lead"') < head.indexOf('data-testid="outlook-paths"') && head.indexOf('data-testid="outlook-paths"') < head.indexOf("<DataStateChip "), "the read, its path, then the states");
});

const row = (expiry: string, callOi: number, putOi: number, total: number): ExpiryRow => ({ expiry, dte: 1, oi: callOi + putOi, callOi, putOi, oiShare: total > 0 ? (callOi + putOi) / total : null, maxPain: null, atmIv: null, sigmaPts: null });
const TODAY = "2026-12-21", OPEN = sessionCloseMs(TODAY)! - 3_600_000;
const ROWS = [row("2026-12-21", 100_000, 114_310, 1_434_310), row("2026-12-22", 0, 0, 1_434_310), row("2027-01-15", 200_000, 820_000, 1_434_310), row("2027-02-19", 150_000, 50_000, 1_434_310)];

test("O5: what each expiry removes, with its count and what is left; nothing without open interest read; an ended session is gone", () => {
  const r = expiryRemovals(ROWS, TODAY, OPEN)!;
  assert.deepEqual(r.map((x) => [x.iso, x.gone, x.left]), [["2026-12-21", 214_310, 1_220_000], ["2026-12-22", 0, 1_220_000], ["2027-01-15", 1_020_000, 200_000], ["2027-02-19", 200_000, 0]]);
  assert.equal(removalLine(r[0]), "Dec 21, 2026: 214,310 contracts end, 15% of those read. 1,220,000 are left.");
  assert.equal(removalLine(r[1]), "Dec 22, 2026: no open contract was read for it, so it removes none of those read.");
  assert.match(removalLine(r[2]), /71% of those read, mostly puts\./); assert.match(removalLine(r[3]), /mostly calls\. None read are left\./);
  assert.deepEqual(removalFace(r, 10), ["Next, Dec 21, 2026: 214,310 contracts end, 15% of those read.", "Largest, Jan 15, 2027: 1,020,000 contracts end, 71% of those read."]);
  // After the close today's expiry has ended: the next one is the next, and the shares are of what is still open.
  const after = expiryRemovals(ROWS, TODAY, sessionCloseMs(TODAY)! + 1000)!;
  assert.equal(after[0].iso, "2026-12-22"); assert.ok(Math.abs(after.reduce((n, x) => n + x.share, 0) - 1) < 1e-9);
  // Not read is not zero.
  const none = ROWS.map((e) => ({ ...e, oi: 0, callOi: 0, putOi: 0, oiShare: null }));
  assert.equal(expiryRemovals(none, TODAY, OPEN), null); assert.equal(expiryRemovals([], TODAY, OPEN), null);
  assert.deepEqual(removalFace(null, 10), [REMOVAL_NOT_READ]);
  for (let used = 0; used <= 40; used++) for (const rs of [r, after, null, r.slice(2, 3)]) { const f = removalFace(rs, used); assert.ok(used + wordCount(f.join(" ")) <= CARD_WORD_BUDGET || !f.length); for (const t of f) assert.doesNotMatch(t, BANNED); }
  for (const t of [...r.map(removalLine), REMOVAL_MEANS]) assert.doesNotMatch(t, BANNED);
});

const candles = Array.from({ length: 40 }, (_, k) => ({ iso: new Date(Date.UTC(2026, 9, 26 + k, 12)).toISOString().slice(0, 10), o: 7300 + k, h: 7310 + k, l: 7290 + k, c: 7305 + k }));
const band = { key: "p", name: "priced range", pts: [{ iso: "2026-12-24", lo: 7250, hi: 7390 }, { iso: "2027-01-15", lo: 7150, hi: 7490 }, { iso: "2027-02-19", lo: 7050, hi: 7590 }] };
const pic = (narrow = false) => buildRangeChart({ today: TODAY, spot: 7320, candles, bands: [band], levels: [{ name: "ceiling", price: 7400, tone: "above", untilIso: "2026-12-24" }, { name: "floor", price: 7240, tone: "below" }], events: [{ iso: "2027-01-08", label: "Jobs report" }], expiries: [{ iso: "2026-12-24", weight: 0.3 }, { iso: "2027-01-15", weight: null }], narrow })!;
const px = (n: number) => Math.round(n).toLocaleString("en-US");

test("R-O6: a finger finds the candle, the level, the expiry, the event or the range, and the line gives its date and prices", () => {
  for (const [narrow, w, h] of [[false, 700, 348], [true, 200, 308]] as const) {
    const c = pic(narrow), say = (x: number, y: number) => { const t = rangeHit(c, x, y, w, h); return t ? [t.kind, rangeHitWords(c, t, px)] : null; };
    const k = c.candles[3];
    assert.deepEqual(say(k.x, 0.5), ["candle", `${new Date(`${k.iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })}: opened ${px(k.o)}, high ${px(k.h)}, low ${px(k.l)}, closed ${px(k.c)}.`]);
    assert.deepEqual(say(0.8, c.levels[0].y), ["level", "Ceiling 7,400: 80 points above the price, counted to Dec 24, 2026."]);
    assert.equal(say(c.expiries[1].x, 0.99)![0], "expiry"); assert.match(say(c.expiries[1].x, 0.99)![1], /^Jan 15, 2027: options expire\. Open interest not read\.$/);
    assert.deepEqual(say(c.events[0].x, 0.02), ["event", "Jan 8, 2027: Jobs report."]);
    assert.deepEqual(say(0.99, 0.02), ["range", "By Feb 19, 2027: 7,050 to 7,590. Priced range."]);
    // Everywhere on the plot answers with something, or nothing is drawn there; never a throw, never a banned word.
    for (let x = 0; x <= 1; x += 0.02) for (let y = 0; y <= 1; y += 0.05) { const t = say(x, y); assert.ok(t && /\d/.test(t[1]) && !/NaN|undefined/.test(t[1]) && !BANNED.test(t[1]), JSON.stringify(t)); }
    assert.equal(rangeHit(c, 1.2, 0.5, w, h), null); assert.equal(rangeHit(c, 0.5, 0.5, 0, h), null);
  }
  const bare = buildRangeChart({ today: TODAY, spot: 7320, candles: [], bands: [], levels: [] })!;
  assert.equal(rangeHit(bare, 0.5, 0.5, 300, 300), null); assert.equal(rangeStep(bare, null, 1), null);
  assert.doesNotMatch(HIT_HINT, BANNED);
});

test("R-O6: the arrow keys walk from the last candle into the range and stop at the ends; the span switch picks real expiries", () => {
  const c = pic();
  let h = rangeStep(c, null, 1)!; assert.equal(h.kind, "range"); assert.equal(h.i, 0);
  h = rangeStep(c, h, -1)!; assert.deepEqual([h.kind, h.i], ["candle", c.candles.length - 1]);
  for (let k = 0; k < 100; k++) h = rangeStep(c, h, 1)!; assert.deepEqual([h.kind, h.i], ["range", 2]);
  for (let k = 0; k < 100; k++) h = rangeStep(c, h, -1)!; assert.deepEqual([h.kind, h.i], ["candle", 0]);
  const ex = ["2026-12-21", "2026-12-23", "2026-12-24", "2027-01-15", "2027-02-19"].map((expiry) => ({ expiry }));
  assert.deepEqual((["week", "month", "all"] as const).map((s) => spanEnd(s, TODAY, ex)), ["2026-12-24", "2027-01-15", "2027-02-19"]);
  assert.equal(spanEnd("week", "2026-12-25", ex), "2027-01-15", "no expiry left this week: the next one there is");
  assert.equal(spanEnd("all", TODAY, []), null);
  const rc = read("client/src/components/RangeChart.tsx");
  assert.match(rc, /touchAction: "pan-y"/, "a finger still scrolls the page up and down, and a slide does not change tab");
  assert.match(rc, /tabIndex=\{0\}/); assert.match(rc, /aria-live="polite"/);
});

test("R-O6: after a span change or a fresh read the marker is on the same thing at its new place, or gone; the last touch wins", () => {
  const all = pic(), short = buildRangeChart({ today: TODAY, spot: 7330, candles: candles.slice(-20), bands: [{ ...band, pts: band.pts.slice(0, 2) }], levels: [{ name: "ceiling", price: 7400, tone: "above" }], events: [], expiries: [{ iso: "2026-12-24", weight: 0.3 }] })!;
  const id = (c: typeof all, h: NonNullable<ReturnType<typeof rangeHit>>) => rangeHitWords(c, h, px).split(":")[0];
  for (const h of [{ kind: "candle", i: 30, x: 0 }, { kind: "range", i: 1, x: 0 }, { kind: "level", i: 0, x: 0 }, { kind: "expiry", i: 0, x: 0 }] as const) {
    const k = rangeKeep(all, h, short)!; assert.equal(k.kind, h.kind); assert.equal(id(short, k), id(all, h), "the same date or level");
    if (h.kind === "candle") assert.equal(k.x, short.candles[k.i].x); if (h.kind === "range") assert.equal(k.x, short.bands[0].pts[k.i].x);
  }
  for (const h of [{ kind: "candle", i: 0, x: 0 }, { kind: "range", i: 2, x: 0 }, { kind: "level", i: 1, x: 0 }, { kind: "expiry", i: 1, x: 0 }, { kind: "event", i: 0, x: 0 }] as const) assert.equal(rangeKeep(all, h, short), null, `${h.kind} is not on the new drawing`);
  assert.equal(rangeKeep(all, null, short), null);
  const rc = read("client/src/components/RangeChart.tsx");
  assert.match(rc, /if \(picked !== said\.current\) \{ said\.current = picked; setOn\(null\); \}/, "a row picked after the picture was tapped replaces it");
  assert.match(rc, /rangeKeep\(on\.on, on\.hit, g\)/);
});

const bar = (date: string, k: number) => ({ date, open: 6800, high: 6810 + (k % 50), low: 6790 - (k % 40), close: 6800 + (k % 7) });
test("R-O7: the prior quarter and prior year from whole bars only, under their own names; a hole in the bars is said, never filled", () => {
  assert.deepEqual([longSpan("quarter", "2026-12-28"), longSpan("quarter", "2027-01-04"), longSpan("year", "2026-12-28")], [["2026-07-01", "2026-09-30"], ["2026-10-01", "2026-12-31"], ["2025-01-01", "2025-12-31"]]);
  const weekdays: string[] = []; for (let t = Date.UTC(2025, 0, 2, 12); t < Date.UTC(2026, 0, 1); t += 864e5) { const d = new Date(t); if (d.getUTCDay() % 6 && !["01-09", "01-20", "02-17", "04-18", "05-26", "06-19", "07-04", "09-01", "11-27", "12-25"].includes(d.toISOString().slice(5, 10))) weekdays.push(d.toISOString().slice(0, 10)); }
  const bars = [...weekdays, ...tradingDaysBetween("2026-01-01", "2026-12-24")].map(bar);
  const [q, y] = longPeriods(bars, "2026-12-28");
  assert.deepEqual([q.reason, y.reason], [null, null]); assert.equal(y.sessions, 250);
  for (const g of [q, y]) {
    const inside = bars.filter((b) => b.date >= g.from && b.date <= g.to), hi = Math.max(...inside.map((b) => b.high)), lo = Math.min(...inside.map((b) => b.low)), cl = inside[inside.length - 1].close;
    const get = (w: string) => g.levels.find((l) => l.name.endsWith(w))!.price;
    assert.deepEqual([get("high"), get("low"), get("close"), get("pivot")], [hi, lo, cl, floorPivots(hi, lo, cl).p]);
    for (const l of g.levels) { assert.match(l.name, /^Prior-(quarter|year) (high|low|close|pivot)$/); assert.doesNotMatch(l.name, /ceiling|floor|wall/i); }
    assert.ok(g.levels.every((l, i) => !i || l.price <= g.levels[i - 1].price), "highest first");
  }
  assert.match(q.title, /^Prior quarter, Jul 1, 2026 to Sep 30, 2026$/);
  assert.match(longPeriodRead("quarter", bars.filter((b) => b.date !== "2026-08-12"), "2026-12-28").reason!, /1 of its sessions has no daily bar, the first Aug 12, 2026/);
  assert.match(longPeriodRead("year", bars.filter((b) => b.date < "2025-03-03" || b.date > "2025-03-14"), "2026-12-28").reason!, /gap from Feb 28, 2025 to Mar 17, 2025/);
  assert.match(longPeriodRead("year", bars.filter((b) => b.date > "2025-06-01"), "2026-12-28").reason!, /gap from Jan 1, 2025/);
  assert.equal(longPeriodRead("year", [], "2026-12-28").reason, "no daily bar was read for it");
  assert.doesNotMatch(LONG_NOTE, BANNED);
});

test("R-O7: the longer levels and the option levels by horizon sit in Details, apart from the weekly record's own list", () => {
  const o = read("client/src/components/outlook/OutlookCards.tsx"), card = o.slice(o.indexOf('<CardDetails id="outlook-levels"'), o.indexOf("function ExpiriesCard("));
  assert.ok(card.indexOf('data-testid="outlook-long-levels"') > 0 && card.indexOf('<LevelHorizons ticker="$SPX" />') > 0);
  assert.doesNotMatch(read("shared/outlook.ts"), /longBarLevels/, "the saved weekly list is unchanged");
});
