import { test } from "node:test";
import assert from "node:assert/strict";
import { followKind, followLine, followThrough, FOLLOW_MAX_ROWS, type OiNextRow } from "../../shared/oiFollowThrough";

const row = (o: Partial<OiNextRow>): OiNextRow => ({ expiry: "2027-01-15", strike: 590, side: "C", prevDay: "2026-12-04", prevVol: 12400, prevOi: 3100, oi: 11900, ...o });

test("the three readings and the unknown one", () => {
  assert.equal(followKind(1000, 250), "opened");
  assert.equal(followKind(1000, 249), "turned_over");
  assert.equal(followKind(1000, -250), "closed");
  assert.equal(followKind(1000, -249), "turned_over");
  assert.equal(followKind(1000, null), "unknown");
  assert.equal(followKind(0, 50), "unknown");
});

test("a rise is stated as a floor on new positions, with both figures and full dates", () => {
  const l = followLine("SPY", row({}));
  assert.equal(l.kind, "opened");
  assert.equal(l.change, 8800);
  assert.equal(l.text, "SPY Jan 15, 2027 $590 call: 12,400 traded on Dec 4, 2026; open interest went from 3,100 to 11,900 (+8,800): at least 8,800 of those contracts were new positions.");
});

test("the floor never exceeds the volume traded", () => {
  // Open interest can rise by more than one session's volume when the earlier figure was stale; the claim stays inside the volume.
  assert.match(followLine("SPY", row({ prevVol: 5000, prevOi: 1000, oi: 9000 })).text, /at least 5,000 of those contracts/);
});

test("a fall, a flat read, and an unknown earlier figure", () => {
  assert.match(followLine("SPY", row({ side: "P", strike: 712.5, prevOi: 20000, oi: 9000 })).text, /\$712\.5 put.*\(-11,000\): at least 11,000 were positions being closed/);
  assert.match(followLine("SPY", row({ prevOi: 5000, oi: 5300 })).text, /\(\+300\): it mostly turned over within the day, or opening and closing offset/);
  const u = followLine("SPY", row({ prevOi: null }));
  assert.equal(u.kind, "unknown");
  assert.match(u.text, /cannot be read/);
});

test("the summary counts every contract and the list shows the busiest", () => {
  const rows = Array.from({ length: 20 }, (_, i) => row({ strike: 500 + i, prevVol: 1000 + i * 100, prevOi: i % 4 === 3 ? null : 1000, oi: i % 4 === 0 ? 2500 + i * 100 : i % 4 === 1 ? 0 : 1050 }));
  const f = followThrough("SPY", rows, "2026-12-07");
  assert.equal(f.n, 20);
  assert.equal(f.lines.length, FOLLOW_MAX_ROWS);
  assert.equal(f.lines[0].strike, 519);
  assert.deepEqual(f.counts, { opened: 5, closed: 5, turned_over: 5, unknown: 5 });
  assert.equal(f.summary, "Of SPY's 20 busiest contracts on Dec 4, 2026, read again on Dec 7, 2026: 5 added to open interest by at least a quarter of their volume, 5 cut it by at least a quarter, 5 changed it by less, 5 had no earlier figure to compare.");
  assert.match(f.note, /does not say who traded/);
});

test("nothing read yet, and only the latest busy session is used", () => {
  const e = followThrough("SPY", [], null);
  assert.equal(e.n, 0);
  assert.match(e.summary, /No next-morning open interest has been read/);
  const f = followThrough("SPY", [row({ prevDay: "2026-12-03" }), row({ prevDay: "2026-12-04", strike: 600 })], "2026-12-07");
  assert.equal(f.n, 1);
  assert.equal(f.busyDay, "2026-12-04");
});
