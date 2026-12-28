// Option levels by horizon (owner review, Dec 20, 2026, R-C6): each horizon counts only its own expiries, with the one
// function every dealer-gamma level uses, and names its basis.
import test from "node:test";
import assert from "node:assert/strict";
import { demoChain } from "../../server/demoMarket";
import { etWallToEpochMs, sessionCloseMs } from "../../server/exchangeCalendar";
import { gexByStrikeFromChain } from "../../server/gammaProfile";
import { expiryFromChain, horizonFromChain, pickableExpiries } from "../../server/levelHorizonMath";
import { thinNote, THIN_OPEN_INTEREST, horizonBasis, HORIZON_DTE, HORIZON_KEYS, HORIZON_LABEL, HORIZON_NOTES } from "../../shared/levelHorizons";
import { wordCount } from "../../shared/aiContext";
import { hasBannedWord } from "../../shared/activeFlow";

const NOW = etWallToEpochMs("2026-10-13", 11 * 60); // 11 AM ET: the second argument is minutes from midnight
const chain = (to: string) => demoChain({ symbol: "NVDA", contractType: "ALL", strikeCount: 60, fromDate: "2026-10-13", toDate: to }, NOW);

test("each horizon counts only its own expiries; the month set is the 45-day set every other card uses", () => {
  const c = chain("2026-11-27");
  const day = horizonFromChain(c, "day", NOW), week = horizonFromChain(c, "week", NOW), month = horizonFromChain(c, "month", NOW);
  for (const h of [day, week, month]) assert.equal(h.state, "ok", `${h.key}: ${h.reason}`);
  assert.equal(day.expiries, 1, "same day is the nearest expiry alone");
  assert.ok(week.expiries >= day.expiries && month.expiries > week.expiries, "wider sets hold more expiries");
  assert.ok(week.lastExpiry! <= "2026-10-20" && month.lastExpiry! <= "2026-11-27");
  assert.ok(day.contracts <= week.contracts && week.contracts < month.contracts);
  const all = gexByStrikeFromChain(c, NOW);
  assert.deepEqual([month.ceiling, month.floor, month.turningPoint], [all.callWall, all.putWall, all.zeroGamma], "1 month equals the 45-day levels");
  const spot = c.underlying.last;
  for (const h of [day, week, month]) { if (h.ceiling != null) assert.ok(h.ceiling >= spot); if (h.floor != null) assert.ok(h.floor < spot); }
});

test("the year set reads further expiries; a chain with none says not read, never a made-up level", () => {
  const wide = chain("2027-10-13");
  const y = horizonFromChain(wide, "year", NOW);
  assert.equal(y.state, "ok", String(y.reason));
  assert.ok(y.lastExpiry! > "2026-11-27", `year reaches past 45 days (${y.lastExpiry})`);
  const none = horizonFromChain({ underlying: { last: 100 }, callExpDateMap: {}, putExpDateMap: {} }, "week", NOW);
  assert.equal(none.state, "not_read");
  assert.deepEqual([none.ceiling, none.floor, none.turningPoint], [null, null, null]);
  assert.match(horizonBasis(none), /^Not read: /);
});

test("every horizon names its basis in under 20 words, with n and full dates; no banned word", () => {
  const c = chain("2026-11-27");
  for (const k of ["day", "week", "month"] as const) {
    const b = horizonBasis(horizonFromChain(c, k, NOW));
    assert.ok(wordCount(b) <= 20, b);
    assert.match(b, /n=[\d,]+ contracts/);
    assert.match(b, /, 2026/);
    assert.ok(!hasBannedWord(b), b);
  }
  assert.match(horizonBasis(horizonFromChain(c, "day", NOW)), /^Nearest expiry only, /);
  assert.match(horizonBasis(horizonFromChain(c, "month", NOW)), /expiries within 45 days/);
  assert.deepEqual(HORIZON_KEYS.map((k) => HORIZON_LABEL[k]), ["Same day", "1 week", "1 month", "1 year"]);
  assert.equal(HORIZON_DTE.month, 45);
  for (const n of HORIZON_NOTES) assert.ok(!hasBannedWord(n), n);
});

test("after the close on expiry day that expiry is gone from every set: 4 PM, and 1 PM on a half day (review of PR #389)", () => {
  const con = (strike: number, d: string, oi = 100, vol = 40) => [{ openInterest: oi, volatility: vol, strikePrice: strike, bid: 1, ask: 1.1, expirationDate: d }];
  const mk = (keys: string[], oi = 100, vol = 40) => { const m: any = {}; for (const k of keys) m[k] = { "95.0": con(95, k.slice(0, 10), oi, vol), "105.0": con(105, k.slice(0, 10), oi, vol) }; return { symbol: "NVDA", underlying: { last: 100, symbol: "NVDA" }, callExpDateMap: m, putExpDateMap: m }; };
  for (const [d, next] of [["2026-12-18", "2026-12-21"], ["2026-11-27", "2026-11-30"]]) {
    const close = sessionCloseMs(d)!, c = mk([`${d}:0`, `${next}:3`]);
    const before = horizonFromChain(c, "day", close - 3_600_000), after = horizonFromChain(c, "day", close + 60_000);
    assert.deepEqual([before.firstExpiry, before.contracts], [d, 4], `${d} before`);
    assert.deepEqual([after.firstExpiry, after.contracts, after.state], [next, 4, "ok"], `${d} after`);
    const week = horizonFromChain(c, "week", close + 60_000);
    assert.deepEqual([week.expiries, week.firstExpiry, week.contracts], [1, next, 4]);
    assert.equal(horizonFromChain(mk([`${d}:0`]), "day", close + 60_000).reason, "every expiry in the chain has passed its close");
  }
  const far = horizonFromChain(mk(["2027-01-15:28"]), "week", sessionCloseMs("2026-12-18")!);
  assert.equal(far.reason, "no expiry with time left within 7 days");
  const at = sessionCloseMs("2026-12-17")!;
  assert.equal(horizonFromChain(mk(["2026-12-24:7"], 0), "week", at).reason, "no contract in this set carries open interest");
});

test("one expiry the reader picks counts only its own contracts, by the same calculation, and sits in the level book under its own chip (R-C23)", async () => {
  const { pickedExpirySet, levelSetChip } = await import("../../shared/levelBook");
  const c = chain("2026-11-27"), dates = pickableExpiries(c, NOW);
  assert.ok(dates.length > 3 && dates.join() === [...dates].sort().join() && new Set(dates).size === dates.length);
  for (const d of dates) {
    const one = expiryFromChain(c, d, NOW);
    assert.equal(one.state, "ok", `${d}: ${one.reason}`);
    assert.deepEqual([one.key, one.expiries, one.firstExpiry, one.lastExpiry], ["expiry", 1, d, d]);
    // The same as the one calculation over a chain that holds that date alone.
    const only = (m: any) => Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith(`${d}:`)));
    const g = gexByStrikeFromChain({ ...c, callExpDateMap: only(c.callExpDateMap), putExpDateMap: only(c.putExpDateMap) }, NOW, 60);
    assert.deepEqual([one.ceiling, one.floor, one.turningPoint], [g.callWall, g.putWall, g.zeroGamma], d);
    const b = horizonBasis(one);
    assert.match(b, /^This expiry only, [A-Z][a-z]{2} \d{1,2}, 2026 \(n=[\d,]+ contracts\)\.$/); assert.ok(wordCount(b) <= 20 && !hasBannedWord(b), b);
    const set = pickedExpirySet({ symbol: "NVDA", expiry: d, levels: one, spot: c.underlying.last, readAtMs: NOW, nowMs: NOW });
    assert.deepEqual([set.set, set.expiry, set.state], ["pickedExpiry", d, "ok"]);
    assert.ok(set.levels.every((l) => ["Call wall", "Turning point", "Put wall"].includes(l.name)), "the table's names, never floor or ceiling");
    assert.match(levelSetChip(set.set, set.takenAtMs, set.state), /^Picked-expiry set · \d{1,2}:\d{2} [AP]M ET, Oct 13, 2026$/);
  }
  assert.equal(expiryFromChain(c, dates[0], NOW).ceiling, horizonFromChain(c, "day", NOW).ceiling, "the nearest date is the same-day set");
  const missing = expiryFromChain(c, "2026-12-25", NOW);
  assert.deepEqual([missing.state, missing.ceiling], ["not_read", null]);
  const no = pickedExpirySet({ symbol: "NVDA", expiry: "2026-12-25", levels: missing, spot: 1, readAtMs: NOW, nowMs: NOW });
  assert.deepEqual([no.state, no.levels.length], ["not_read", 0]); assert.match(no.reason!, /Dec 25, 2026/);
});

test("an expiry with few open contracts says its levels are weak; an older server that sends no count says nothing", () => {
  const h = { state: "ok" as const, openInterest: THIN_OPEN_INTEREST - 1 };
  assert.match(thinNote(h)!, /^Few open contracts \(1,999\): read these as weak\.$/);
  assert.equal(thinNote({ ...h, openInterest: THIN_OPEN_INTEREST }), null);
  assert.equal(thinNote({ state: "ok" }), null);
  assert.equal(thinNote({ state: "not_read", openInterest: 0 }), null);
});

test("a picked expiry's turning point does not move between two closed-hours requests on one chain, nor within the session", () => {
  // One chain, received at 3:59 PM; asked for in the evening and again in the night.
  const got = etWallToEpochMs("2026-10-13", 15 * 60 + 59), eve = etWallToEpochMs("2026-10-13", 17 * 60), night = etWallToEpochMs("2026-10-14", 3 * 60);
  const c = { ...chain("2026-11-27"), receivedAtMs: got }, raw = (d: string, at: number) => {
    const only = (m: any) => Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith(`${d}:`)));
    return gexByStrikeFromChain({ ...c, callExpDateMap: only(c.callExpDateMap), putExpDateMap: only(c.putExpDateMap) }, at, 60).zeroGamma;
  };
  const dates = pickableExpiries(c, eve); assert.deepEqual(pickableExpiries(c, night), dates);
  let moved = 0, turning = 0;
  for (const d of dates) {
    const a = expiryFromChain(c, d, eve), b = expiryFromChain(c, d, night);
    assert.deepEqual([b.turningPoint, b.ceiling, b.floor, b.contracts], [a.turningPoint, a.ceiling, a.floor, a.contracts], d);
    if (a.turningPoint != null) turning++;
    if (raw(d, eve) !== raw(d, night)) moved++;
  }
  assert.ok(turning > 0, "the sample has a turning point to hold still");
  assert.ok(moved > 0, "priced at the time of asking, the same chain would have given two numbers");
  for (const k of ["day", "week", "month"] as const) assert.equal(horizonFromChain(c, k, eve).turningPoint, horizonFromChain(c, k, night).turningPoint, k);
  // In the session one chain gives one number however long it is held; the next chain has its own time.
  const live = { ...c, receivedAtMs: etWallToEpochMs("2026-10-13", 11 * 60) }, d = pickableExpiries(live, live.receivedAtMs)[0];
  assert.equal(expiryFromChain(live, d, live.receivedAtMs + 60_000).turningPoint, expiryFromChain(live, d, live.receivedAtMs + 14 * 60_000).turningPoint);
});
