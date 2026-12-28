// The review of PR #408 (Dec 28, 2026): its cases for the long-dated tracking, each held to its answer. Made-up chains.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { etWallToEpochMs, nextTradingDay } from "../../shared/exchangeCalendar.ts";
import * as L from "../../shared/longFlow.ts";
import { hasFlowBanned } from "../../shared/flowRead.ts";
import { glanceFlow, glanceLine, untimedLine } from "../../shared/flowChart.ts";
import { lookSession, whyText, worthALook } from "../../shared/worthALook.ts";
import { initLongFlow, loadLong, pruneLong, saveLong, type LongDb } from "../../server/longFlowStore.ts";

const D0 = "2026-11-02", day = (n: number) => { let d = D0; for (let i = 0; i < n; i++) d = nextTradingDay(d); return d; };
const at = (d: string, m = 950) => etWallToEpochMs(d, m), EXP = "2027-12-17";
const row = (k: number, x: any = {}): any => { const t = x.type ?? "C", e = x.expiry ?? EXP; return { occ: `XYZ${e}${t}${k}`, type: t, strike: k, expiry: e, volume: 20, oi: 5000, bid: 19.9, ask: 20.1, last: 20.1, tradeMs: at(D0), ...x }; };
const see = (b: L.LongBook, n: number, rows: any[], x: any = {}) => { L.settleLong(b, day(n), at(day(n), 570)); L.observeLong(b, { symbol: "XYZ", day: day(n), readMs: at(day(n), x.min), spot: x.spot ?? 200, oiPosted: x.posted ?? true, rows }); };
const reply = (b: L.LongBook, n: number) => L.longResponse(b, { symbol: null, day: day(n), nowMs: at(day(n), 990) });
const only = (b: L.LongBook, n: number) => { const r = reply(b, n); assert.equal(r.rows.length, 1, JSON.stringify(r.rows.map((v) => v.id))); return r.rows[0]; };
const book = (first: any = {}, x: any = {}) => { const b = L.newLongBook(); see(b, 0, [row(220, { volume: 10_000, ...first })], x); return b; };

test("1: a second busy day that turned over never un-opens the first", () => {
  const b = book(); see(b, 1, [row(220, { oi: 15_000 })]);
  see(b, 2, [row(220, { oi: 15_000, volume: 50_000 })]); assert.equal(only(b, 2).state, "open", "waiting for the next posting");
  for (const n of [3, 4]) { see(b, n, [row(220, { oi: 15_000 })]); const v = only(b, n); assert.equal(v.state, "open"); assert.equal(v.opened, 10_000); assert.equal(v.left, 10_000); assert.equal(v.done, null); }
  const c = book(); see(c, 1, [row(220, { oi: 15_000, volume: 40_000 })]); see(c, 2, [row(220, { oi: 55_000 })]);
  assert.equal(only(c, 2).opened, 50_000, "two busy days in a row, both rises real");
  // The first day turned over; the next busy day is still waiting: not known, and not dropped.
  const d = book(); see(d, 1, [row(220, { volume: 30_000 })]); assert.equal(only(d, 1).state, "unknown"); assert.equal(only(d, 1).short, "a new busy day, not posted yet");
  see(d, 2, [row(220, { oi: 35_000 })]); assert.equal(only(d, 2).opened, 30_000);
});

test("2: two busy days with no posting between them share one rise", () => {
  const b = book(); see(b, 1, [row(220, { volume: 10_000 })], { posted: false }); see(b, 2, [row(220, { oi: 15_000 })]);
  assert.equal(only(b, 2).opened, 10_000); assert.equal(only(b, 2).left, 10_000); assert.equal(only(b, 2).state, "open");
});

test("a position that is over and then busy again is a new one, not the old one reopened", () => {
  const b = book(); see(b, 1, [row(220, { oi: 15_000 })]); see(b, 2, [row(220, { oi: 5000 })]); see(b, 3, [row(220, { oi: 5000, volume: 20_000 })]); see(b, 4, [row(220, { oi: 25_000 })]);
  const r = reply(b, 4); assert.deepEqual(r.rows.map((v) => [v.seenDay, v.state, v.opened]), [[day(3), "open", 20_000]]); assert.deepEqual(r.past.map((v) => [v.seenDay, v.state]), [[D0, "closed"]]);
});

test("3: a doubling, a halving or a reverse split stops the old position after three sessions and never blocks a new one", () => {
  // Doubled, most of the rise gone but the contract still held: a plain rise, read on.
  const a = book(); see(a, 1, [row(220, { oi: 15_000 })]); see(a, 2, [row(220, { oi: 9000 }), row(500, { volume: 100_000, oi: 10 })], { spot: 400 });
  assert.deepEqual(reply(a, 2).rows.map((v) => [v.legs[0].strike, v.state]).sort(), [[220, "smaller"], [500, "unknown"]]);
  // Halved with no first-day open interest: nothing can settle it.
  const b = book({}, { posted: false }); see(b, 1, [row(110, { volume: 50_000, oi: 10 })], { spot: 100 });
  assert.deepEqual(reply(b, 1).rows.map((v) => v.legs[0].strike).sort(), [110, 220], "the new order is listed the same day");
  for (let n = 2; n < 6; n++) see(b, n, [row(220, { oi: 9000 }), row(110, { oi: 50_010 })], { spot: 100 });
  let r = reply(b, 5); assert.deepEqual(r.rows.map((v) => [v.legs[0].strike, v.state]), [[110, "open"]]);
  assert.equal(r.past[0].done, "untraced"); assert.equal(r.past[0].short, "price jump: following stopped"); assert.match(r.past[0].why, /not settled in 3 sessions, so it is no longer followed/);
  // A reverse split: the old symbol is gone; it ends even when the ticker is not read again.
  const c = book(); see(c, 1, [row(220, { oi: 15_000 })]); see(c, 2, [row(2200, { oi: 0 })], { spot: 2000 }); L.settleLong(c, day(5), at(day(5), 570));
  r = reply(c, 5); assert.equal(r.rows.length, 0); assert.equal(r.past[0].done, "untraced");
  // The price drifting on between reads does not turn an unsettled 2-for-1 into an ordinary move.
  const d = book(); see(d, 1, [row(220, { oi: 15_000 })]); see(d, 2, [row(110, { oi: 15_000 }), row(220, { oi: 0 })], { spot: 100, posted: false }); see(d, 3, [row(110, { oi: 30_000 }), row(220, { oi: 0 })], { spot: 80 });
  const v = only(d, 3); assert.equal(v.legs[0].strike, 110); assert.equal(v.left, 10_000);
  // One bad price read, then back: nothing is held.
  const e = book(); see(e, 1, [row(220, { oi: 15_000 })]); see(e, 1, [], { spot: 100, min: 951 }); see(e, 1, [row(220, { oi: 15_000 })], { min: 952 }); assert.equal(only(e, 1).state, "open");
});

test("3, second review: a contract started while an older row waited is folded back in: one contract, one row, one volume", () => {
  // A halving: 20,000 traded before the open interest posts, 30,000 later; the posted share says a plain fall.
  const a = book(); see(a, 1, [row(220, { oi: 15_000 })]);
  see(a, 2, [row(220, { oi: 0, volume: 20_000 })], { spot: 100, posted: false, min: 575 }); assert.equal(reply(a, 2).rows.length, 2, "listed at once while the jump is open");
  see(a, 2, [row(220, { oi: 14_000, volume: 30_000 })], { spot: 100 }); let v = only(a, 2); assert.equal(v.seenDay, D0); assert.equal(v.again, 1);
  see(a, 3, [row(220, { oi: 44_000 })], { spot: 100 }); v = only(a, 3); assert.equal(v.opened, 40_000, "10,000 then 30,000, not 20,000 more"); assert.equal(v.left, 39_000); assert.equal(reply(a, 3).past.length, 0);
  // A 2-for-1 split with the new 110C busy across the wait, over two days.
  const b = book(); see(b, 1, [row(220, { oi: 15_000 })]);
  see(b, 2, [row(110, { oi: 0, volume: 20_000 }), row(220, { oi: 0 })], { spot: 100, posted: false });
  see(b, 3, [row(110, { oi: 30_000, volume: 200 }), row(220, { oi: 0 })], { spot: 100 }); v = only(b, 3);
  assert.equal(v.seenDay, D0); assert.equal(v.legs[0].strike, 110); assert.deepEqual(v.splits.map((s) => s.n), [2]); assert.equal(v.again, 1, "the busy day in the wait is kept");
  const e = Array.from(b.items.values()).find((i) => !i.done)!.legs[0].events[1]; assert.deepEqual([e.day, e.volume], [day(2), 10_000], "in the units it was first seen in");
  see(b, 4, [row(110, { oi: 30_000 })], { spot: 100 }); assert.equal(only(b, 4).state, "open");
  // Never settled: the new row stays, the old one ends.
  const c = book({}, { posted: false }); see(c, 1, [row(220, { oi: 7000, volume: 20_000 }), row(110, { oi: 10 })], { spot: 100 });
  for (let n = 2; n < 6; n++) see(c, n, [row(220, { oi: 27_000 }), row(110, { oi: 10 })], { spot: 100 });
  const r = reply(c, 5); assert.deepEqual(r.rows.map((q) => [q.seenDay, q.state]), [[day(1), "open"]]); assert.equal(r.past[0].done, "untraced");
});

test("a small rise is called little, never none", () => {
  const b = book(); see(b, 1, [row(220, { oi: 5300 })]); see(b, 2, [row(220, { oi: 5300 })]);
  assert.equal(L.STATE_WORD[reply(b, 2).past[0].state], "Little net rise"); assert.doesNotMatch(readFileSync("shared/longFlow.ts", "utf8"), /\bno net rise/i);
});

test("4: a spread's price keeps its sign, says paid or received, and drops the percent when it means nothing", () => {
  const t = at(D0), b = L.newLongBook();
  see(b, 0, [row(240, { volume: 3000, last: 10, bid: 9.8, ask: 10 }), row(170, { type: "P", volume: 3000, last: 13, bid: 13, ask: 13.2, tradeMs: t })]);
  const m = (n: number, c: number, p: number) => see(b, n, [row(240, { oi: 8000, bid: c - 0.1, ask: c + 0.1 }), row(170, { type: "P", oi: 8000, bid: p - 0.1, ask: p + 0.1 })]);
  m(1, 16, 12.8); let v = only(b, 1);
  assert.equal(v.kind, "risk_reversal"); assert.equal(v.priceSeen, -3.2); assert.equal(v.priceNow, 3.2); assert.equal(L.seenPrice(v), "received 3.20"); assert.equal(L.nowPrice(v), "net 3.20"); assert.equal(L.priceChange(v), "+$6.40");
  m(2, 8, 13); v = only(b, 2); assert.equal(L.nowPrice(v), "net −5.00"); assert.equal(L.priceChange(v), "−$1.80");
  assert.equal(L.priceChange({ priceSeen: 10, priceNow: 12, net: true }), "+$2.00, +20%"); assert.equal(L.priceChange({ priceSeen: 0.1, priceNow: 3, net: true }), "+$2.90"); assert.equal(L.priceChange({ priceSeen: 10, priceNow: -1, net: true }), "−$11.00");
  assert.equal(L.seenPrice({ priceSeen: 10, net: true }), "paid 10.00"); assert.equal(L.priceChange({ priceSeen: 10, priceNow: 12, net: false }), "+20%");
});

test("5: a calendar after its near leg expires shows the far leg alone: its size, its price, its date", () => {
  const N = "2026-12-18", b = L.newLongBook();
  see(b, 0, [row(200, { expiry: N, volume: 3000, last: 8, bid: 8, ask: 8.2 }), row(200, { volume: 3000, last: 30, bid: 29.6, ask: 30 })]);
  let n = 1;
  for (; day(n) <= N; n++) see(b, n, [row(200, { expiry: N, oi: day(n) >= "2026-12-15" ? 5000 : 8000, bid: 1, ask: 1.2 }), row(200, { oi: 8000, bid: 34, ask: 34.2 })]);
  for (let k = 0; k < 20; k++, n++) see(b, n, [row(200, { oi: 7000, bid: 44, ask: 44.2 })]);
  const v = only(b, n - 1);
  assert.equal(v.kind, "calendar"); assert.equal(v.expiredLegs, 1); assert.equal(v.net, false); assert.equal(v.opened, 3000); assert.equal(v.left, 2000); assert.equal(v.state, "smaller");
  assert.ok(Math.abs(v.priceSeen! - 29.8) < 1e-9 && Math.abs(v.priceNow! - 44.1) < 1e-9); assert.equal(v.priceDay, day(n - 1)); assert.equal(v.oiDays[v.oiDays.length - 1].day, day(n - 1)); assert.equal(v.read, v.sessions);
  assert.match(L.longLine(v), /one leg expired, the figures are the 200C Dec 17, 2027 alone/); assert.match(L.longLine(v), /price of the leg shown 29\.80 then, 44\.10/);
});

test("a net is never put together from two days", () => {
  const b = L.newLongBook(); see(b, 0, [row(200, { volume: 3000, last: 30, bid: 29.6, ask: 30 }), row(260, { volume: 3000, last: 12, bid: 12, ask: 12.4 })]);
  see(b, 1, [row(200, { oi: 8000, bid: 34, ask: 34.2 }), row(260, { oi: 8000, bid: 13, ask: 13.2 })]); see(b, 2, [row(200, { oi: 8000, bid: 50, ask: 50.2 })]);
  const v = only(b, 2); assert.equal(v.priceDay, day(1)); assert.equal(v.priceNow, 21);
});

test("6: the words describe the net rise, and Details says what other holders can do to it", () => {
  const b = book({ oi: 40_000 }); see(b, 1, [row(220, { oi: 50_000 })]); see(b, 2, [row(220, { oi: 42_000 })]);
  const v = only(b, 2); assert.equal(L.leftText(v), "2,000 of the 10,000 rise remains"); assert.equal(v.why, "2,000 of the 10,000 rise remains in open interest");
  assert.match(L.longDetailLines(reply(b, 2)).join(" "), /someone else opening can hide a close, and someone else closing can look like one/);
  const g = book(); see(g, 1, [row(220, { oi: 15_000 })]); see(g, 2, [row(220, { oi: 30_000 })]); assert.equal(L.leftText(only(g, 2)), "the whole 10,000 rise remains");
  const src = readFileSync("shared/longFlow.ts", "utf8"); assert.doesNotMatch(src, /opened contracts are still|contract opened is still|gave back/);
});

test("7: every not-known row gives its own short, true reason; pending is said only when a posting is due", () => {
  const s = (b: L.LongBook, n: number) => { const v = only(b, n); assert.equal(v.state, "unknown"); assert.equal(L.leftText(v), v.short); assert.ok(!hasFlowBanned(v.short) && v.short!.split(" ").length <= 9, v.short!); return v.short; };
  assert.equal(s(book(), 0), "open interest due Nov 3, 2026");
  const noBase = book({}, { posted: false }); see(noBase, 1, [row(220, { oi: 9000 })]); assert.equal(s(noBase, 1), "no first-day open interest");
  assert.equal(s(book(), 3), "no open interest read since");
  const out = book(); see(out, 1, [row(300)]); see(out, 2, [row(300)]); assert.equal(s(out, 2), "strike outside the chain read");
  const old = book(); see(old, 1, [row(220, { oi: 15_000 })]); assert.equal(s(old, 6), "last read Nov 3, 2026");
  const jump = book(); see(jump, 1, [row(220, { oi: 0 }), row(110, { oi: 0 })], { spot: 100, posted: false }); assert.equal(s(jump, 1), "price jump: a split or a move");
  assert.doesNotMatch(readFileSync("shared/longFlow.ts", "utf8"), /open interest pending/);
});

test("8: an unread whale scan is said above the rows the other scans gave", () => {
  const ui = readFileSync("client/src/components/WhaleFlowPanel.tsx", "utf8");
  assert.match(ui, /whaleState === "unavailable" \? `Large contracts not read: the whale scan is unavailable/);
  assert.ok(ui.includes("{reading && rows.length === 0 ? (") && ui.indexOf("{notes.map((n)") < ui.indexOf("{reading && rows.length === 0 ? ("), "above the rows, whatever the rows are");
});

test("9: volume from hours that were not read is in no bar and never the busiest", () => {
  const t = (m: number) => etWallToEpochMs("2026-12-28", m) / 1000, s = [];
  for (let m = 571; m <= 600; m++) s.push({ t: t(m), callVolume: (m - 570) * 1000, putVolume: 0 });
  for (let m = 751; m < 780; m++) s.push({ t: t(m), callVolume: (m - 570) * 1000, putVolume: 0 });
  const g = glanceFlow(s)!;
  assert.equal(glanceLine(g), "Busiest: 9:30 AM to 10:00 AM: calls 29K, puts 0"); assert.equal(g.bars[6].calls, 28_000); assert.equal(g.untimed, 152_000); assert.equal(g.calls, 209_000);
  assert.equal(untimedLine(g), "152K traded while not read: in the totals, in no bar."); assert.equal(untimedLine({ ...g, untimed: 1000 }), null);
  assert.match(readFileSync("client/src/components/flow/CallPutChart.tsx", "utf8"), /data-testid="glance-untimed"/);
});

test("'large today' is said only of today's session", () => {
  const w = { symbol: "SPY", occ: "x", type: "C", strike: 1, expiration: "2026-12-28", premium: 3e6, volume: 1, openInterest: 1, sentiment: "BULLISH", isNewStrike: false, volOiRatio: 20 } as any;
  assert.deepEqual(worthALook([w], [], [], "2026-12-26").map(whyText), [["large Dec 24, 2026"]]); assert.deepEqual(worthALook([w], [], [], "2026-12-28").map(whyText), [["large today"]]);
  assert.equal(lookSession(etWallToEpochMs("2026-12-28", 9 * 60)), "2026-12-24", "before the open the totals are the last session's"); assert.equal(lookSession(etWallToEpochMs("2026-12-28", 9 * 60 + 30)), "2026-12-28");
  assert.match(readFileSync("client/src/components/WhaleFlowPanel.tsx", "utf8"), /trackingPositions, etDate\(\), lookSession\(Date\.now\(\)\)\)/);
});

test("a long run does not grow: finished positions leave memory, and the database is pruned while it runs", async () => {
  let db: LongDb; try { db = new (createRequire(import.meta.url)("better-sqlite3"))(":memory:"); } catch { db = new (await import("node:sqlite" as string)).DatabaseSync(":memory:") as LongDb; }
  initLongFlow(db);
  const b = L.newLongBook(); let d = "2026-01-05";
  for (let n = 0; n < 60; n++, d = nextTradingDay(d)) {
    const ms = etWallToEpochMs(d, 950), out = [...L.settleLong(b, d, ms)];
    for (let q = 0; q < 8; q++) {
      const fresh = Array.from({ length: 50 }, (_, i) => ({ occ: `T${q}C${n}-${i}`, type: "C", strike: 100 + n * 50 + i, expiry: "2028-01-21", volume: 1000 + ((i * 7919 + n * 31 + q) % 5000), oi: 5000, bid: 19.9, ask: 20.1, last: 20.1, tradeMs: null }));
      out.push(...L.observeLong(b, { symbol: `T${q}`, day: d, readMs: ms, spot: 200, oiPosted: true, rows: fresh as any }));
    }
    saveLong(db, Array.from(new Set(out)));
  }
  assert.ok(b.items.size <= L.MAX_FOLLOWED + 400, `${b.items.size} in memory after 60 days`);
  const rows = () => Number(db.prepare("SELECT COUNT(*) AS n FROM long_flow").get().n), before = rows(), open = Number(db.prepare("SELECT COUNT(*) AS n FROM long_flow WHERE done IS NULL").get().n);
  assert.equal(before, 24_000); pruneLong(db, "2027-06-01"); assert.equal(rows(), open, "only finished rows past the keep time leave"); assert.equal(open, 600);
  assert.equal(loadLong(db, "2027-06-01").items.size, 600);
  assert.match(readFileSync("server/longFlow.ts", "utf8"), /if \(running && ready\) \{ try \{ pruneLong\(/);
});
