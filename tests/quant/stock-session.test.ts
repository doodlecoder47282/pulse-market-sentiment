import { test } from "node:test";
import assert from "node:assert/strict";
import { stockSessionAt } from "../../shared/stockSession";

// December 2026 is EST (UTC-5).
const at = (iso: string) => stockSessionAt(Date.parse(iso));

test("the first overnight session: Sunday 2026-12-06 from 9:00 PM ET, trade date Monday", () => {
  assert.equal(at("2026-12-07T01:59:00Z").state, "closed");            // Sun 8:59 PM
  const s = at("2026-12-07T02:00:00Z");                                 // Sun 9:00 PM
  assert.equal(s.state, "overnight");
  assert.equal(s.tradeDate, "2026-12-07");
  assert.match(s.line, /trade date Dec 7, 2026/);
  assert.match(s.line, /Options are closed until 9:30 AM ET/);
});

test("a full weekday walks overnight, early, regular, late, pause, overnight", () => {
  assert.equal(at("2026-12-08T08:59:00Z").state, "overnight");         // Tue 3:59 AM
  assert.equal(at("2026-12-08T08:59:00Z").tradeDate, "2026-12-08");
  assert.equal(at("2026-12-08T09:00:00Z").state, "early");             // 4:00 AM
  assert.equal(at("2026-12-08T14:30:00Z").state, "regular");           // 9:30 AM
  assert.equal(at("2026-12-08T21:00:00Z").state, "late");              // 4:00 PM
  assert.equal(at("2026-12-09T00:59:00Z").state, "late");              // 7:59 PM
  assert.equal(at("2026-12-09T01:00:00Z").state, "pause");             // 8:00 PM
  assert.equal(at("2026-12-09T01:00:00Z").tradeDate, null);
  const n = at("2026-12-09T02:00:00Z");                                 // 9:00 PM
  assert.equal(n.state, "overnight");
  assert.equal(n.tradeDate, "2026-12-09");
});

test("the week ends Friday 8:00 PM; Saturday and Sunday daytime are closed", () => {
  assert.equal(at("2026-12-12T00:59:00Z").state, "late");              // Fri 7:59 PM
  assert.equal(at("2026-12-12T01:00:00Z").state, "closed");            // Fri 8:00 PM: no pause, the week is over
  assert.equal(at("2026-12-12T02:30:00Z").state, "closed");            // Fri 9:30 PM
  assert.equal(at("2026-12-12T17:00:00Z").state, "closed");            // Sat noon
  assert.equal(at("2026-12-13T17:00:00Z").state, "closed");            // Sun noon
  assert.match(at("2026-12-13T17:00:00Z").line, /Overnight trading starts at 9:00 PM ET/);
});

test("a holiday: nothing the night before, trading resumes 9:00 PM that evening", () => {
  // Christmas, Friday 2026-12-25. Thursday 12-24 is a half day.
  assert.equal(at("2026-12-25T02:30:00Z").state, "closed");            // Thu 9:30 PM: Friday is a holiday
  assert.equal(at("2026-12-25T15:00:00Z").state, "closed");            // Fri 10:00 AM
  // Monday 2027-01-18 (holiday): Sunday night closed, Monday 9:00 PM overnight with Tuesday's trade date.
  assert.equal(at("2027-01-18T02:30:00Z").state, "closed");            // Sun 9:30 PM
  const m = at("2027-01-19T02:30:00Z");                                 // Mon 9:30 PM
  assert.equal(m.state, "overnight");
  assert.equal(m.tradeDate, "2027-01-19");
});

test("a half day: regular ends 1:00 PM, late runs four hours, then closed until the evening", () => {
  assert.equal(at("2026-11-27T17:00:00Z").state, "regular");           // Fri 12:00 PM
  assert.equal(at("2026-11-27T19:00:00Z").state, "late");              // 2:00 PM
  assert.equal(at("2026-11-27T22:30:00Z").state, "closed");            // 5:30 PM, and it is a Friday
});
