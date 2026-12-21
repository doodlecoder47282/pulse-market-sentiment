// Option levels by horizon (owner review, Dec 20, 2026, R-C6): each horizon counts only its own expiries, with the one
// function every dealer-gamma level uses, and names its basis.
import test from "node:test";
import assert from "node:assert/strict";
import { demoChain } from "../../server/demoMarket";
import { etWallToEpochMs } from "../../server/exchangeCalendar";
import { gexByStrikeFromChain } from "../../server/gammaProfile";
import { horizonFromChain } from "../../server/levelHorizonMath";
import { horizonBasis, HORIZON_DTE, HORIZON_KEYS, HORIZON_LABEL, HORIZON_NOTES } from "../../shared/levelHorizons";
import { wordCount } from "../../shared/aiContext";
import { hasBannedWord } from "../../shared/activeFlow";

const NOW = etWallToEpochMs("2026-10-13", 11, 0);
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
