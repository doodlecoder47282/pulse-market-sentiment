import { test } from "node:test";
import assert from "node:assert/strict";
import { earningsJump, type TermPoint } from "../../shared/earningsJump";

// Ordinary variance 0.09 a year (30% vol), plus a report worth (6%)^2 = 0.0036 that lands before the second expiry.
const DAY = 1 / 365, RATE = 0.09, LUMP = 0.06 ** 2;
const term = (withLump: boolean): TermPoint[] => [
  { expiry: "2026-12-11", T: 5 * DAY, w: RATE * 5 * DAY },
  { expiry: "2026-12-18", T: 12 * DAY, w: RATE * 12 * DAY + (withLump ? LUMP : 0) },
  { expiry: "2026-12-24", T: 18 * DAY, w: RATE * 18 * DAY + (withLump ? LUMP : 0) },
];

test("the report's own move is the lump left after the ordinary rate is taken off", () => {
  const j = earningsJump(term(true), "2026-12-15", "AMC", "NVDA");
  assert.equal(j.state, "ok");
  assert.equal(j.expiry, "2026-12-18");
  assert.ok(Math.abs(j.jumpPct! - 6) < 1e-6, String(j.jumpPct));
  assert.match(j.line, /^For the report by itself, options price a move of about 6\.0% either way \(one standard deviation\)/);
  assert.match(j.line, /not a forecast\.$/);
});

test("a report after the close belongs to the next expiration, one before the open to the same day's", () => {
  // Report on the 18th, after the close: the 18th's options expire before the move, so the 24th's hold it.
  const t: TermPoint[] = [term(false)[0], { ...term(false)[1] }, { expiry: "2026-12-24", T: 18 * DAY, w: RATE * 18 * DAY + LUMP }, { expiry: "2026-12-31", T: 25 * DAY, w: RATE * 25 * DAY + LUMP }];
  assert.equal(earningsJump(t, "2026-12-18", "AMC", "X").expiry, "2026-12-24");
  assert.equal(earningsJump(t, "2026-12-18", "UNK", "X").expiry, "2026-12-24");
  assert.equal(earningsJump(term(true), "2026-12-18", "BMO", "X").expiry, "2026-12-18");
});

test("no extra move priced, no clean stretch, or options that stop short: said, not guessed", () => {
  assert.equal(earningsJump(term(false), "2026-12-15", "AMC", "X").state, "none");
  assert.match(earningsJump(term(false), "2026-12-15", "AMC", "X").line, /not pricing an extra move/);
  assert.equal(earningsJump(term(true), "2027-01-20", "AMC", "X").state, "unknown");
  // One expiration only, holding the report: nothing to compare with.
  assert.equal(earningsJump([term(true)[1]], "2026-12-15", "AMC", "X").state, "unknown");
  // The report is before the first expiration: the stretch after it gives the ordinary rate.
  const first = earningsJump([{ expiry: "2026-12-11", T: 5 * DAY, w: RATE * 5 * DAY + LUMP }, { expiry: "2026-12-18", T: 12 * DAY, w: RATE * 12 * DAY + LUMP }], "2026-12-08", "AMC", "X");
  assert.ok(Math.abs(first.jumpPct! - 6) < 1e-6);
  // A later expiration quoted with less total variance is flattened, never turned into a negative rate.
  const noisy = earningsJump([term(true)[0], term(true)[1], { expiry: "2026-12-24", T: 18 * DAY, w: 0.001 }], "2026-12-15", "AMC", "X");
  assert.ok(noisy.state === "ok" && noisy.jumpPct! > 0);
});
