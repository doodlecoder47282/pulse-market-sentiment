import { test } from "node:test";
import assert from "node:assert/strict";
import { avgDollarVolume, gexScale } from "../../shared/gexScale";

const bars = (n: number, close = 100, volume = 1_000_000) => Array.from({ length: n }, () => ({ close, volume }));

test("average dollar volume uses the last 20 usable sessions and needs 10", () => {
  assert.deepEqual(avgDollarVolume(bars(30)), { usd: 100_000_000, n: 20 });
  assert.equal(avgDollarVolume(bars(9)), null);
  assert.deepEqual(avgDollarVolume([...bars(12), { close: 0, volume: 5 }]), { usd: 100_000_000, n: 12 });
});

test("the same reading on a large and a small ticker", () => {
  const big = gexScale({ callUsd: 9e8, putUsd: 4e8, strikes: 40 }, { usd: 5e10, n: 20 }, "SPY")!;
  const small = gexScale({ callUsd: 9e5, putUsd: 4e5, strikes: 12 }, { usd: 5e7, n: 20 }, "XYZ")!;
  assert.ok(Math.abs(big.tiltPct - small.tiltPct) < 1e-9);
  assert.ok(Math.abs(big.sharePct! - small.sharePct!) < 1e-9);
  assert.ok(Math.abs(big.tiltPct - (5 / 13) * 100) < 1e-9);
  assert.ok(Math.abs(big.sharePct! - 1) < 1e-9);
  assert.match(big.line, /leans to the call side/);
  assert.match(big.line, /last 20 sessions/);
  assert.match(big.line, /noticeable against the tape/);
  assert.match(big.line, /40 strikes within 15%/);
});

test("calls and puts that nearly cancel read as offset, not as a call lean", () => {
  const r = gexScale({ callUsd: 100e6, putUsd: 99e6, strikes: 5 }, null, "XYZ")!;
  assert.ok(Math.abs(r.tiltPct - 100 / 199) < 1e-9);
  assert.match(r.line, /nearly offset/);
  assert.equal(r.sharePct, null);
  assert.match(r.line, /not given/);
});

test("put-side lean and a tiny share", () => {
  const put = gexScale({ callUsd: 1, putUsd: 8, strikes: 3 }, { usd: 1e6, n: 15 }, "XYZ")!;
  assert.match(put.line, /leans to the put side/);
  assert.match(put.line, /under 0\.1%/);
});

test("nothing to read gives null", () => {
  assert.equal(gexScale({ callUsd: 0, putUsd: 0, strikes: 10 }, { usd: 1, n: 20 }, "XYZ"), null);
  assert.equal(gexScale({ callUsd: 5, putUsd: 1, strikes: 2 }, null, "XYZ"), null);
  assert.equal(gexScale({ callUsd: NaN, putUsd: 1, strikes: 9 }, null, "XYZ"), null);
});
