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
  const big = gexScale([{ total: 6e8, totalAbs: 8e8 }, { total: -2e8, totalAbs: 4e8 }, { total: 1e8, totalAbs: 1e8 }], { usd: 5e10, n: 20 }, "SPY")!;
  const small = gexScale([{ total: 6e5, totalAbs: 8e5 }, { total: -2e5, totalAbs: 4e5 }, { total: 1e5, totalAbs: 1e5 }], { usd: 5e7, n: 20 }, "XYZ")!;
  assert.ok(Math.abs(big.tiltPct - small.tiltPct) < 1e-9);
  assert.ok(Math.abs(big.sharePct! - small.sharePct!) < 1e-9);
  assert.ok(Math.abs(big.tiltPct - (5 / 13) * 100) < 1e-9);
  assert.ok(Math.abs(big.sharePct! - 1) < 1e-9);
  assert.match(big.line, /leans to the call side/);
  assert.match(big.line, /last 20 sessions/);
  assert.match(big.line, /noticeable against the tape/);
  assert.match(big.line, /across 3 strikes/);
});

test("put-side lean, balance, and missing volume", () => {
  const put = gexScale([{ total: -5, totalAbs: 5 }, { total: -3, totalAbs: 4 }, { total: 1, totalAbs: 1 }], { usd: 1e6, n: 15 }, "XYZ")!;
  assert.match(put.line, /leans to the put side/);
  assert.match(put.line, /under 0\.1%/);
  const flat = gexScale([{ total: 5, totalAbs: 5 }, { total: -5, totalAbs: 5 }, { total: 0.5, totalAbs: 1 }], null, "XYZ")!;
  assert.match(flat.line, /nearly offset/);
  assert.equal(flat.sharePct, null);
  assert.match(flat.line, /not given/);
});

test("nothing to read gives null", () => {
  assert.equal(gexScale([], { usd: 1, n: 20 }, "XYZ"), null);
  assert.equal(gexScale([{ total: 1, totalAbs: 1 }, { total: NaN, totalAbs: 1 }], null, "XYZ"), null);
});
