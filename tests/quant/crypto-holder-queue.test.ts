import { test } from "node:test";
import assert from "node:assert/strict";
import { holderReadDue, holderReadOrder, holdersUsable, HOLDER_FAST_RETRY_MS, HOLDER_FAST_TRIES, HOLDER_MAX_MINUTES, type HolderQueueItem } from "../../shared/cryptoHolderQueue";
import { profileReadout } from "../../shared/cryptoProfile";

const SLOW = 30 * 60_000, now = 1_800_000_000_000;
const it = (o: Partial<HolderQueueItem>): HolderQueueItem => ({ securityCheckedAt: now - 3 * 60_000, authorityActive: false, top10Pct: null, listed: false, tries: 1, score: 50, ...o });

test("a listed coin with an unread share is retried within minutes, a bounded number of times", () => {
  assert.equal(holderReadDue(it({ securityCheckedAt: null }), now, SLOW), true);
  assert.equal(holderReadDue(it({ listed: true }), now, SLOW), true);
  assert.equal(holderReadDue(it({ listed: true, securityCheckedAt: now - HOLDER_FAST_RETRY_MS + 1 }), now, SLOW), false);
  // Not listed: the normal pace, as before.
  assert.equal(holderReadDue(it({ listed: false }), now, SLOW), false);
  assert.equal(holderReadDue(it({ listed: false, securityCheckedAt: now - SLOW - 1 }), now, SLOW), true);
  // Out of fast tries: back to the normal pace, so one unreadable coin cannot hold the queue.
  assert.equal(holderReadDue(it({ listed: true, tries: HOLDER_FAST_TRIES }), now, SLOW), false);
  assert.equal(holderReadDue(it({ listed: true, tries: HOLDER_FAST_TRIES, securityCheckedAt: now - SLOW - 1 }), now, SLOW), true);
  // Share already read: only an active authority brings it back.
  assert.equal(holderReadDue(it({ listed: true, top10Pct: 22, securityCheckedAt: now - SLOW - 1 }), now, SLOW), false);
  assert.equal(holderReadDue(it({ top10Pct: 22, authorityActive: true, securityCheckedAt: now - SLOW - 1 }), now, SLOW), true);
});

test("listed coins waiting on the share go first, fewest tries first, then score", () => {
  const a = it({ listed: true, tries: 3, score: 90 }), b = it({ listed: true, tries: 0, score: 40 }), c = it({ listed: false, score: 99, securityCheckedAt: null }), d = it({ listed: true, top10Pct: 30, score: 95 });
  assert.deepEqual([a, b, c, d].sort(holderReadOrder), [b, a, c, d]);
});

test("a share read late counts only within fifteen minutes of the signal and before the sampled peak", () => {
  const at = now, m = 60_000;
  assert.equal(holdersUsable({ top10Pct: 31 }, at, at + 60 * m), 31);
  assert.equal(holdersUsable({ top10Pct: 31, top10ReadAt: at + 5 * m }, at, at + 60 * m), 31);
  assert.equal(holdersUsable({ top10Pct: 31, top10ReadAt: at + HOLDER_MAX_MINUTES * m + 1 }, at, at + 60 * m), null);
  assert.equal(holdersUsable({ top10Pct: 31, top10ReadAt: at + 5 * m }, at, at + 4 * m), null);
  assert.equal(holdersUsable({ top10Pct: 31, top10ReadAt: at + 5 * m }, at, null), 31);
  assert.equal(holdersUsable({ top10Pct: null, top10ReadAt: at }, at, null), null);
  assert.equal(holdersUsable(null, at, null), null);
});

test("the profile reads the share through the same rule", () => {
  const rows = [0, 1].map((i) => ({
    id: `r${i}`, detectedAt: now + i, verdict: "WATCH", verdictCode: null, symbol: "X", coinKey: `c${i}`, outcome: "DOUBLED",
    mcapAtSignal: 1e5, liquidityAtSignal: 2e4, peakMcap: 3e5, peakAt: now + 3_600_000, peakLiquidity: null, lastMcap: 2e5, lastLiquidity: null,
    features: { top10Pct: 25, top10ReadAt: i === 0 ? now + 60_000 : now + 3 * 3_600_000 },
  }));
  const out = profileReadout(rows as any);
  const row = [...out.separating, ...out.rest].find((r: any) => r.key === "top10Pct") as any;
  assert.ok(row, "the top-10 row is in the readout");
  assert.equal(row.n, 1);
});
