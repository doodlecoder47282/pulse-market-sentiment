import { test } from "node:test";
import assert from "node:assert/strict";
import { FLOW_EVERY_MS, FLOW_AFTER_CLOSE_MS, FLOW_FAR_WINDOWS, FLOW_NEAR_DTE, flowPassDue, flowPassRequests } from "../../shared/flowCollect";
import { applyRead, quoteSide, KEEP_MIN_VOLUME } from "../../shared/contractBuild";
import { chainStrikePlan, chainLadderSegments, MAX_HALF_WIDTH_PCT, MAX_STRIKE_COUNT } from "../../server/schwabDataPolicy";

const open = 1_800_000_000_000, close = open + 6.5 * 3_600_000;

test("a pass is due every five minutes of the session and for ten minutes after, never outside it", () => {
  assert.equal(flowPassDue(open - 1, null, open, close), false);
  assert.equal(flowPassDue(open, null, open, close), true);
  assert.equal(flowPassDue(open + 60_000, open, open, close), false);
  assert.equal(flowPassDue(open + FLOW_EVERY_MS, open, open, close), true);
  assert.equal(flowPassDue(close + FLOW_AFTER_CLOSE_MS, open, open, close), true);
  assert.equal(flowPassDue(close + FLOW_AFTER_CLOSE_MS + 1, open, open, close), false);
  // No session today.
  assert.equal(flowPassDue(open, null, null, null), false);
});

test("the far windows start where the near ladder ends, leave no gap, and the pass fits the request budget", () => {
  assert.equal(FLOW_FAR_WINDOWS[0].fromDte, FLOW_NEAR_DTE + 1);
  for (let i = 1; i < FLOW_FAR_WINDOWS.length; i++) assert.equal(FLOW_FAR_WINDOWS[i].fromDte, FLOW_FAR_WINDOWS[i - 1].toDte + 1);
  const worst = flowPassRequests(3, chainLadderSegments(FLOW_NEAR_DTE).length);
  // One pass with nothing cached, against 100 requests a minute shared with the whole terminal.
  assert.ok(worst <= 25, `worst case ${worst}`);
  // To the last listed expiry: SPY lists about three years out (Dec 2029 from Dec 2026).
  assert.ok(FLOW_FAR_WINDOWS[FLOW_FAR_WINDOWS.length - 1].toDte >= 3 * 365 + 30);
});

test("flow coverage asks for the widest band at any tenor, and says when the strike cap cut it", () => {
  const far = chainStrikePlan({ symbol: "SPY", spot: 680, dteMax: 400, coverage: "flow" });
  assert.equal(far.halfWidthPct, MAX_HALF_WIDTH_PCT);
  assert.equal(far.strikeCount, MAX_STRIKE_COUNT);
  assert.equal(far.capped, true);
  const near = chainStrikePlan({ symbol: "SPY", spot: 680, dteMax: 3, coverage: "flow" });
  assert.equal(near.halfWidthPct, MAX_HALF_WIDTH_PCT);
  // The default is unchanged.
  assert.ok(chainStrikePlan({ symbol: "SPY", spot: 680, dteMax: 3 }).halfWidthPct < MAX_HALF_WIDTH_PCT);
});

test("the side is where the last trade sat in the quote, and unknown when the quote cannot say", () => {
  assert.equal(quoteSide({ bid: 4, ask: 5, last: 5 }), "ask");
  assert.equal(quoteSide({ bid: 4, ask: 5, last: 4.95 }), "ask");
  assert.equal(quoteSide({ bid: 4, ask: 5, last: 4.05 }), "bid");
  assert.equal(quoteSide({ bid: 4, ask: 5, last: 4.5 }), "mid");
  assert.equal(quoteSide({ bid: 4, ask: 4, last: 4 }), "mid");
  assert.equal(quoteSide({ bid: null, ask: 5, last: 5 }), "unknown");
  assert.equal(quoteSide({ bid: 5, ask: 4, last: 4.5 }), "unknown");
  assert.equal(quoteSide({ last: 4.5 }), "unknown");
});

test("a step carries the quote it was read with, and null when the chain had none", () => {
  const seen = new Map<string, number>();
  const row = { occ: "SPY270219P00615000", side: "P" as const, expiry: "2027-02-19", strike: 615, openInterest: 900, last: 4.2 };
  const first = applyRead(seen, [{ ...row, volume: KEEP_MIN_VOLUME, bid: 4.0, ask: 4.2 }], open);
  assert.deepEqual([first[0].bid, first[0].ask], [4.0, 4.2]);
  const next = applyRead(seen, [{ ...row, volume: 20_000 }], open + FLOW_EVERY_MS);
  assert.deepEqual([next[0].volume, next[0].bid, next[0].ask], [20_000 - KEEP_MIN_VOLUME, null, null]);
});
