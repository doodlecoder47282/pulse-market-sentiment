import { test } from "node:test";
import assert from "node:assert/strict";
import { movePrice, moveSpan } from "../../shared/movePrice";

// A year of closes alternating +1% and -1% a day: every one-session move is about 1%, every two-session move about 0.
const closes = Array.from({ length: 300 }, (_, k) => 100 * (k % 2 ? 1.01 : 1));

test("counts the stretches that moved more than the priced move, with their n", () => {
  const rich = movePrice({ name: "TEST", spot: 100, straddle: 2, sessions: 1, closes, expiryLabel: "Fri Dec 4" });
  assert.equal(rich.state, "ok");
  assert.equal(rich.windows, 252);
  assert.equal(rich.beyond, 0);
  assert.equal(rich.verdict, "rich");
  assert.equal(rich.lines[0], "Options are pricing a move of about 2.0% either way by Fri Dec 4 (the cost of the at-the-money call and put together). Over the last year, TEST moved more than that across one session in 0 of 252 stretches.");
  assert.match(rich.lines[1], /^By the desk's rule \(under 30 in 100\) that is priced large beside its own past year: buying both the call and the put needs a bigger move, either way,/);
  assert.doesNotMatch(rich.lines.join(' '), /spread/);
  assert.match(rich.lines[2], /if moves followed a bell curve/);
  const cheap = movePrice({ name: "TEST", spot: 100, straddle: 0.5, sessions: 1, closes });
  assert.equal(cheap.beyond, 252);
  assert.equal(cheap.verdict, "cheap");
  // Across two sessions the same series barely moves: the same straddle is now rich.
  const two = movePrice({ name: "TEST", spot: 100, straddle: 0.5, sessions: 2, closes });
  assert.equal(two.beyond, 0);
  assert.match(two.lines[0], /across 2 sessions in 0 of 252 stretches/);
});

test("says why when it cannot be read, and never gives a count from too few closes", () => {
  assert.match(movePrice({ name: "T", spot: 100, straddle: null, sessions: 2, closes }).reason!, /not both quoted/);
  assert.match(movePrice({ name: "T", spot: 100, straddle: 2, sessions: 0, closes }).reason!, /closes today/);
  const few = movePrice({ name: "T", spot: 100, straddle: 2, sessions: 1, closes: closes.slice(0, 40) });
  assert.equal(few.state, "unavailable");
  assert.match(few.reason!, /too few daily closes to compare with \(39 stretches, 60 needed\)/);
  assert.deepEqual(few.lines, []);
});

test("the in-line verdict sits between the two hand-set lines", () => {
  // One session in three moves 3%, the rest 0.2%: a 1% straddle is exceeded about 33 in 100.
  const c = [100];
  for (let k = 1; k < 300; k++) c.push(c[k - 1] * (k % 3 === 0 ? 1.03 : 1.002));
  const r = movePrice({ name: "T", spot: 100, straddle: 1, sessions: 1, closes: c });
  assert.equal(r.verdict, "in line");
  assert.equal(r.beyond, 84);
});

test("the span: a closed day and the pre-open count the coming session whole; in session by how much is left; expiry day in session gives none", () => {
  const open = 1_000_000, close = open + 390 * 60_000, day = { trading: true, openMs: open, closeMs: close };
  // Saturday with a Friday expiry: sessionsUntil gives 4 (Tuesday to Friday); five closes lie ahead.
  assert.equal(moveSpan(4, { trading: false, openMs: null, closeMs: null }, 0).sessions, 5);
  assert.equal(moveSpan(0, day, open - 1).sessions, 1);            // expiry day, before the open
  assert.equal(moveSpan(0, day, open + 60_000).sessions, null);    // expiry day, in session
  assert.equal(moveSpan(1, day, open + 60 * 60_000).sessions, 2);  // an hour in: today counted
  assert.match(moveSpan(1, day, open + 60 * 60_000).note!, /counted as a whole session/);
  assert.equal(moveSpan(1, day, close - 60 * 60_000).sessions, 1); // an hour left: today dropped
  assert.match(moveSpan(1, day, close - 60 * 60_000).note!, /not counted/);
  assert.equal(moveSpan(1, day, close + 1).sessions, 1);           // after the close
  assert.equal(moveSpan(0, day, close + 1).sessions, null);
  assert.equal(moveSpan(-1, day, open).sessions, null);
  const closes = Array.from({ length: 300 }, (_, k) => 100 * (k % 2 ? 1.01 : 1));
  assert.match(movePrice({ name: "T", spot: 100, straddle: 2, sessions: 2, closes, todayNote: "Today is counted as a whole session though part of it has passed, which makes the options look a little cheaper than they are." }).lines[2], /not independent\. Today is counted as a whole session/);
});
