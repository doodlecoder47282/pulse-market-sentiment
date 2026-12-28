// Long-dated positions followed from day to day (owner review, Dec 20, 2026, R-S6): no live data exists, so the rules are
// proved on made-up chains over many sessions: open interest not posted yet, a missing day, expiry, splits (and a fall that
// looks like one), inferred spreads, a restart, and the words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { addDays, etWallToEpochMs, isTradingDay, nextTradingDay } from "../../shared/exchangeCalendar.ts";
import {
  CLOSED_SHARE, LONG_LIMITS, LONG_RULES, MAX_FOLLOWED, OPEN_SHARE, STALE_SESSIONS, STATE_WORD, expiriesText, leftText, longDetailLines, longLine, longResponse,
  newLongBook, observeLong, settleLong, splitGuess, strikesText, viewLong, type LongBook, type LongRow,
} from "../../shared/longFlow.ts";
import { initLongFlow, loadLong, saveLong, type LongDb } from "../../server/longFlowStore.ts";
import { sampleLongFlow } from "../../server/longFlowSample.ts";
import { hasFlowBanned } from "../../shared/flowRead.ts";

const D0 = "2026-11-02";
const day = (n: number) => { let d = D0; for (let i = 0; i < n; i++) d = nextTradingDay(d); return d; };
const at = (d: string, min = 15 * 60 + 50) => etWallToEpochMs(d, min);
const occ = (sym: string, e: string, t: string, k: number) => `${sym}${e.slice(2).replace(/-/g, "")}${t}${String(Math.round(k * 1000)).padStart(8, "0")}`;
const EXP = "2027-12-17";
const row = (sym: string, k: number, x: Partial<LongRow> = {}): LongRow => {
  const type = x.type ?? "C", expiry = x.expiry ?? EXP;
  return { occ: occ(sym, expiry, type, k), type, strike: k, expiry, volume: 20, oi: 5000, bid: 19.9, ask: 20.1, last: 20.1, tradeMs: at(D0), ...x };
};
const see = (b: LongBook, n: number, rows: LongRow[], x: { sym?: string; spot?: number; posted?: boolean; min?: number } = {}) =>
  observeLong(b, { symbol: x.sym ?? "XYZ", day: day(n), readMs: at(day(n), x.min), spot: x.spot ?? 200, oiPosted: x.posted ?? true, rows });
const one = (b: LongBook, n: number) => { settleLong(b, day(n), at(day(n), 16 * 60 + 30)); const it = Array.from(b.items.values())[0]; return viewLong(it, day(n), at(day(n), 16 * 60 + 30)); };
/** Busy on day 0 with 10,000 contracts on 5,000 open interest at 20.10: about $20M. */
const start = (x: Partial<LongRow> = {}) => { const b = newLongBook(); see(b, 0, [row("XYZ", 220, { volume: 10_000, ...x })]); return b; };

test("the size rule: $1M and 60 days on a single name, $5M on an index product, and nothing below", () => {
  const f = (sym: string, r: LongRow) => { const b = newLongBook(); see(b, 0, [r], { sym }); return b.items.size; };
  assert.equal(f("XYZ", row("XYZ", 220, { volume: 500 })), 1, "500 x 20.10 x 100 is $1.005M");
  assert.equal(f("XYZ", row("XYZ", 220, { volume: 490 })), 0);
  assert.equal(f("SPY", row("SPY", 220, { volume: 500 })), 0, "$1M is not notable on an index product");
  assert.equal(f("SPY", row("SPY", 220, { volume: 2_500 })), 1);
  assert.equal(f("XYZ", row("XYZ", 220, { volume: 10_000, expiry: "2026-12-18" })), 0, "46 days out");
  assert.equal(f("XYZ", row("XYZ", 220, { volume: 10_000, expiry: "2027-01-15" })), 1, "74 days out");
});

test("the day it is seen: not known, with the morning the answer is due; a read before the figures post adds none", () => {
  const b = start();
  let v = one(b, 0);
  assert.equal(v.state, "unknown"); assert.match(v.why, /posted the morning of Nov 3, 2026/); assert.equal(leftText(v), "open interest due Nov 3, 2026");
  // The next morning's first chain still carries the prior figures: not posted, so nothing is read from them.
  see(b, 1, [row("XYZ", 220, { oi: 5000 })], { posted: false, min: 9 * 60 + 35 });
  v = one(b, 1);
  assert.equal(v.state, "unknown"); assert.equal(v.opened, null);
  assert.equal(v.oiDays.length, 1, "the unposted figure is not kept as the day's");
  // Posted later the same day.
  see(b, 1, [row("XYZ", 220, { oi: 14_000 })], { min: 10 * 60 });
  v = one(b, 1);
  assert.equal(v.state, "open"); assert.equal(v.opened, 9000); assert.equal(v.left, 9000);
  // A later read that day without posted figures keeps the posted one.
  see(b, 1, [row("XYZ", 220, { oi: null })], { posted: false });
  assert.equal(one(b, 1).left, 9000);
});

test("still open, smaller, closed: from the opened contracts left in open interest; closed is final after two mornings", () => {
  const b = start();
  see(b, 1, [row("XYZ", 220, { oi: 15_000 })]);
  see(b, 2, [row("XYZ", 220, { oi: 5000 + 10_000 * OPEN_SHARE })]); assert.equal(one(b, 2).state, "open");
  see(b, 3, [row("XYZ", 220, { oi: 10_000 })]);
  let v = one(b, 3); assert.equal(v.state, "smaller"); assert.equal(leftText(v), "5,000 of the 10,000 rise remains");
  see(b, 4, [row("XYZ", 220, { oi: 5000 + 10_000 * CLOSED_SHARE })]);
  v = one(b, 4); assert.equal(v.state, "closed"); assert.equal(v.done, null, "one morning is not final");
  see(b, 5, [row("XYZ", 220, { oi: 9_800 })]); assert.equal(one(b, 5).state, "smaller", "the figure was corrected");
  see(b, 6, [row("XYZ", 220, { oi: 5_100 })]); see(b, 7, [row("XYZ", 220, { oi: 5_050 })]);
  v = one(b, 7); assert.equal(v.state, "closed"); assert.equal(v.done, "closed"); assert.equal(v.asOf, day(6));
  // Finished: a later rise is someone else's, and does not reopen it.
  see(b, 8, [row("XYZ", 220, { oi: 30_000 })]); assert.equal(one(b, 8).state, "closed");
});

test("price now against when seen, on the middle of the quote both times", () => {
  const b = start();
  see(b, 1, [row("XYZ", 220, { oi: 15_000, bid: 24.9, ask: 25.1, last: 3 })]);
  const v = one(b, 1);
  assert.equal(v.priceSeen, 20); assert.equal(v.priceNow, 25);
  assert.match(longLine(v), /price 20\.00 then, 25\.00 on Nov 3, 2026 \(\+25%\)/);
});

test("volume that opened nothing is said so and dropped from the list, never called a position", () => {
  const b = start();
  see(b, 1, [row("XYZ", 220, { oi: 5_300 })]); see(b, 2, [row("XYZ", 220, { oi: 5_300 })]);
  const v = one(b, 2);
  assert.equal(v.state, "not_opened"); assert.equal(v.done, "not_opened"); assert.match(v.why, /rose 300 on 10,000 traded/);
  const r = longResponse(b, { symbol: null, day: day(2), nowMs: at(day(2)) });
  assert.equal(r.rows.length, 0); assert.equal(r.past.length, 1); assert.equal(r.state, "none");
});

test("a missing day: the sessions read are counted, and an old figure stops standing in for now", () => {
  const b = start();
  see(b, 1, [row("XYZ", 220, { oi: 15_000 })]);
  see(b, 4, [row("XYZ", 220, { oi: 14_900 })]); // days 2 and 3 were not read
  let v = one(b, 4); assert.equal(v.state, "open"); assert.equal(v.read, 2); assert.equal(v.sessions, 4); assert.match(longLine(v), /read on 2 of 4 sessions since/);
  v = one(b, 4 + STALE_SESSIONS); assert.equal(v.state, "open", "up to three sessions old it stands, with its date"); assert.equal(v.asOf, day(4));
  v = one(b, 5 + STALE_SESSIONS); assert.equal(v.state, "unknown"); assert.match(v.why, /last read Nov 6, 2026/); assert.equal(v.left, null);
  // The first morning after was the missing one: what opened is capped at the day's own volume.
  const c = start();
  see(c, 3, [row("XYZ", 220, { oi: 40_000 })]);
  assert.equal(one(c, 3).opened, 10_000, "days in between can hold other trading");
  // Its strike outside the chain that was read.
  const d = start(); see(d, 1, [row("XYZ", 220, { oi: 15_000 })]); for (const n of [2, 3, 4, 5]) see(d, n, [row("XYZ", 300)]);
  assert.match(one(d, 5).why, /its strike is outside the chain now read/);
});

test("no posted figure on the day it was seen: not known for good, not guessed", () => {
  const b = newLongBook();
  see(b, 0, [row("XYZ", 220, { volume: 10_000, oi: 0 })], { posted: false });
  see(b, 1, [row("XYZ", 220, { oi: 15_000 })]);
  const v = one(b, 1); assert.equal(v.state, "unknown"); assert.match(v.why, /not posted on the day it was seen/);
});

test("expiry: finished after the close of its last day, with what was left; expired before any answer says so", () => {
  const e = "2027-01-08", b = start({ expiry: e });
  let n = 1; for (; day(n) < e; n++) see(b, n, [row("XYZ", 220, { expiry: e, oi: 13_000 })]);
  assert.equal(day(n), e); see(b, n, [row("XYZ", 220, { expiry: e, oi: 12_000 })], { min: 11 * 60 });
  const it = Array.from(b.items.values())[0];
  assert.equal(viewLong(it, e, at(e, 11 * 60)).state, "open", "still trading that morning");
  const v = one(b, n); assert.equal(v.state, "expired"); assert.equal(v.done, "expired"); assert.match(v.why, /7,000 of the 8,000 rise remains in open interest/);
  assert.equal(one(b, n + 5).sessions, v.sessions, "sessions stop at the expiry");
  const c = start({ expiry: e }); assert.match((settleLong(c, "2027-01-11", at("2027-01-11")), viewLong(Array.from(c.items.values())[0], "2027-01-11", at("2027-01-11"))).why, /expired before a next-day open interest was read/);
});

test("a 4-for-1 split: the contract is found on the lower strike, in the units of the day it was seen", () => {
  assert.deepEqual(splitGuess(200, 51), { n: 4, reverse: false }); assert.equal(splitGuess(200, 140), null, "a 30% fall is a fall"); assert.deepEqual(splitGuess(5, 49), { n: 10, reverse: true });
  const b = start(); see(b, 1, [row("XYZ", 220, { oi: 15_000 })]);
  // The morning of the split, before figures post: nothing is recorded, and it says why.
  const post = (oi: number, x: Partial<LongRow> = {}) => row("XYZ", 55, { oi, bid: 5.4, ask: 5.6, last: 5.5, ...x });
  // The old symbol (220C) is listed again as a new far strike with no open interest: never read as the position.
  see(b, 2, [post(15_000), row("XYZ", 220, { oi: 0 })], { spot: 51, posted: false, min: 9 * 60 + 32 });
  let v = one(b, 2); assert.equal(v.state, "unknown"); assert.match(v.why, /1\/4 on Nov 4, 2026: a split or a fall, not settled yet/);
  see(b, 2, [post(60_000, { volume: 400 }), row("XYZ", 220, { oi: 0 })], { spot: 51 });
  v = one(b, 2);
  assert.equal(v.state, "open"); assert.equal(v.left, 10_000); assert.equal(v.legs[0].strike, 55); assert.equal(v.legs[0].strikeSeen, 220);
  assert.equal(v.priceNow, 22, "5.50 x 4"); assert.equal(v.spotNow, 204); assert.equal(strikesText(v), "55C");
  assert.match(longLine(v), /4-for-1 split on Nov 4, 2026, inferred/);
  see(b, 3, [post(40_000)], { spot: 50 }); assert.equal(one(b, 3).left, 5000, "in the units it was seen in");
  assert.equal(b.items.size, 1, "the new symbol is not a second position");
});

test("a split where the old symbol now names another contract: the 100 strike was the 200", () => {
  const b = newLongBook();
  see(b, 0, [row("XYZ", 200, { volume: 10_000 }), row("XYZ", 100, { volume: 10, oi: 900 })]);
  see(b, 1, [row("XYZ", 200, { oi: 15_000 }), row("XYZ", 100, { oi: 900 })]);
  see(b, 2, [row("XYZ", 100, { oi: 30_000, bid: 9.9, ask: 10.1, last: 10 }), row("XYZ", 50, { oi: 1800 })], { spot: 100 });
  const v = one(b, 2); assert.equal(v.state, "open"); assert.equal(v.left, 10_000); assert.equal(v.legs[0].strike, 100);
});

test("a real halving is a fall, not a split; a reverse split is said, not followed", () => {
  const b = start(); see(b, 1, [row("XYZ", 220, { oi: 15_000 })]);
  see(b, 2, [row("XYZ", 220, { oi: 14_800, bid: 1.9, ask: 2.1, last: 2 }), row("XYZ", 110, { oi: 700 })], { spot: 100 });
  let v = one(b, 2); assert.equal(v.state, "open"); assert.equal(v.splits.length, 0); assert.equal(v.legs[0].strike, 220); assert.equal(v.priceNow, 2);
  const c = newLongBook(); see(c, 0, [row("XYZ", 6, { volume: 90_000, oi: 100, bid: 0.9, ask: 1.1, last: 1 })], { spot: 5 }); see(c, 1, [row("XYZ", 6, { oi: 80_000 })], { spot: 5 });
  see(c, 2, [row("XYZ", 50, { oi: 40 })], { spot: 50 });
  v = one(c, 2); assert.equal(v.state, "unknown"); assert.match(v.why, /rose about 10 times on Nov 4, 2026: a rise, or a reverse split, which gives the contract a new symbol/);
});

test("the same contract busy again adds to the position; it is one row", () => {
  const b = start(); see(b, 1, [row("XYZ", 220, { oi: 15_000 })]); see(b, 2, [row("XYZ", 220, { oi: 15_000, volume: 6_000 })]); see(b, 3, [row("XYZ", 220, { oi: 21_000 })]);
  const v = one(b, 3); assert.equal(b.items.size, 1); assert.equal(v.opened, 16_000); assert.equal(v.again, 1); assert.equal(v.state, "open");
});

test("inferred spreads: legs within two seconds and sizes within a tenth; a butterfly is one, two, one", () => {
  const t = at(D0, 12 * 60);
  const rows = (gap: number, q = 1000) => [row("XYZ", 200, { volume: 1000, last: 30, bid: 29.6, ask: 30, tradeMs: t }), row("XYZ", 260, { volume: q, last: 12, bid: 12, ask: 12.4, tradeMs: t + gap })];
  const kinds = (r: LongRow[]) => { const b = newLongBook(); see(b, 0, r, { min: 12 * 60 }); return Array.from(b.items.values()).map((i) => i.kind).sort(); };
  assert.deepEqual(kinds(rows(1500)), ["single", "single", "vertical"], "each leg is also over $1M alone");
  assert.ok(!kinds(rows(2500)).includes("vertical")); assert.ok(!kinds(rows(500, 1200)).includes("vertical"));
  const b = newLongBook(); see(b, 0, rows(500), { min: 12 * 60 });
  const r = longResponse(b, { symbol: null, day: D0, nowMs: t });
  assert.equal(r.rows.length, 1, "its legs are not listed again beside it"); assert.equal(expiriesText(r.rows[0]), "Dec 17, 2027"); assert.match(longLine(r.rows[0]), /inferred vertical/);
  // One leg opened and the other did not: it may have moved an older position.
  see(b, 1, [row("XYZ", 200, { oi: 6000 }), row("XYZ", 260, { oi: 5000 })]);
  assert.match(viewLong(Array.from(b.items.values()).find((i) => i.kind === "vertical")!, day(1), at(day(1))).why, /one leg only/);
  assert.ok(kinds([row("XYZ", 180, { volume: 800, last: 40, ask: 40, bid: 39, tradeMs: t }), row("XYZ", 200, { volume: 1600, last: 30, bid: 30, ask: 31, tradeMs: t + 100 }), row("XYZ", 220, { volume: 800, last: 21, ask: 21, bid: 20, tradeMs: t + 200 })]).includes("butterfly"));
});

test("only what one read added is paired: volume from earlier in the day is not matched again", () => {
  const b = newLongBook(), t = at(D0, 12 * 60);
  see(b, 0, [row("XYZ", 200, { volume: 3000, last: 3, bid: 2.9, ask: 3.0, tradeMs: t - 9e5 }), row("XYZ", 260, { volume: 50, last: 1, tradeMs: t - 9e5 })], { min: 11 * 60 });
  see(b, 0, [row("XYZ", 200, { volume: 7000, last: 3, bid: 2.8, ask: 3.0, tradeMs: t }), row("XYZ", 260, { volume: 4050, last: 1.2, bid: 1.2, ask: 1.3, tradeMs: t + 300 })], { min: 12 * 60 });
  const v = Array.from(b.items.values()).find((i) => i.kind === "vertical");
  assert.ok(v, "4,000 against 4,000 in the second read"); assert.equal(v!.legs[0].events[0].volume, 4000);
});

test("a restart: kept rows load to the same answer, and the day's volume is not counted twice", async () => {
  let db: LongDb;
  try { const S = createRequire(import.meta.url)("better-sqlite3"); db = new S(":memory:"); } catch { const { DatabaseSync } = await import("node:sqlite" as string); db = new DatabaseSync(":memory:") as unknown as LongDb; }
  initLongFlow(db); initLongFlow(db);
  const t = at(D0, 12 * 60), pair = () => [row("XYZ", 200, { volume: 1000, last: 30, bid: 29.6, ask: 30, tradeMs: t }), row("XYZ", 260, { volume: 1000, last: 12, bid: 12, ask: 12.4, tradeMs: t })];
  let b = newLongBook(); saveLong(db, see(b, 0, pair(), { min: 12 * 60 }));
  b = loadLong(db, D0); saveLong(db, see(b, 0, pair(), { min: 12 * 60 + 5 }));
  assert.equal(Array.from(b.items.values()).find((i) => i.kind === "vertical")!.legs[0].events[0].volume, 1000);
  for (const n of [1, 2, 3]) { b = loadLong(db, day(n)); saveLong(db, see(b, n, [row("XYZ", 200, { oi: 6000 - n }), row("XYZ", 260, { oi: 6000 })])); }
  const live = longResponse(b, { symbol: null, day: day(3), nowMs: at(day(3)) }), back = longResponse(loadLong(db, day(3)), { symbol: null, day: day(3), nowMs: at(day(3)) });
  assert.deepEqual(back, live); assert.equal(back.rows[0].oiDays.length, 4);
  for (const it of settleLong(b, "2028-01-03", at("2028-01-03"))) saveLong(db, [it]);
  assert.equal(loadLong(db, "2029-06-01").items.size, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM long_flow_days").get().n, 0, "finished positions past the keep time leave with their day rows");
});

test("the limit drops the smallest and says how many", () => {
  const b = newLongBook();
  see(b, 0, Array.from({ length: MAX_FOLLOWED + 5 }, (_, i) => row("XYZ", 100 + i, { volume: 600 + i, tradeMs: null })));
  const r = longResponse(b, { symbol: null, day: D0, nowMs: at(D0) });
  assert.equal(r.followed, MAX_FOLLOWED); assert.equal(r.dropped, 5); assert.match(longDetailLines(r)[0], /5 of the smallest were dropped/);
});

test("the sample shows every state on any clock, holiday and weekend included", () => {
  for (let d = "2026-12-20", i = 0; i < 40; i++, d = addDays(d, 1)) for (const m of [30, 12 * 60, 23 * 60]) {
    const r = sampleLongFlow(null, etWallToEpochMs(d, m)), s = (l: typeof r.rows) => l.map((v) => v.state).sort().join();
    assert.equal(s(r.rows), "open,open,open,smaller,unknown", `${d} ${m}`); assert.equal(s(r.past), "closed,expired,not_opened", `${d} ${m}`);
    assert.ok(isTradingDay(r.day) && r.sample);
  }
});

test("words: none of the banned ones, inferred said, limits said; no request of its own", () => {
  const r = sampleLongFlow(null, at("2026-12-28"));
  const all = [...longDetailLines(r), ...[...r.rows, ...r.past].flatMap((v) => [longLine(v), leftText(v), v.why]), ...Object.values(STATE_WORD), ...LONG_RULES.map((x) => x.text), ...LONG_LIMITS];
  assert.deepEqual(all.filter(hasFlowBanned), []);
  assert.match(LONG_LIMITS.join(" "), /cannot show who traded, one party or many, a sweep, or legs traded together/); assert.match(LONG_LIMITS.join(" "), /once a day/);
  for (const v of [...r.rows, ...r.past]) if (v.state !== "unknown") assert.match(longLine(v), /\(inferred\)/);
  const src = readFileSync("server/longFlow.ts", "utf8") + readFileSync("shared/longFlow.ts", "utf8");
  assert.doesNotMatch(src, /getOptionChain|fetch\(|from "\.\/schwab"/);
  assert.match(readFileSync("server/contractVolume.ts", "utf8"), /observeLongFlow\(symbol, asOfMs, flatRows, spot, oiPosted\)/);
});
