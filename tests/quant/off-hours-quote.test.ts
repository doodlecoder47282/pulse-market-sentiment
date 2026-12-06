import { test } from "node:test";
import assert from "node:assert/strict";
import { offHoursNote } from "../../shared/offHoursQuote";

test("an outside-hours price is labelled with the regular close; a session price is not", () => {
  // The owner's case: closed 728.11, last after-hours trade 723.29.
  const n = offHoursNote(723.29, 728.11, false)!;
  assert.equal(n.label, "off hours · closed 728.11");
  assert.match(n.title, /closed at 728\.11; the price is -0\.66% from that close/);
  assert.equal(offHoursNote(101, 100, false)!.label, "off hours · closed 100.00");
  assert.match(offHoursNote(101, 100, false)!.title, /the price is \+1\.00% from that close/);
  assert.equal(offHoursNote(723.29, 728.11, true), null, "while the session trades the last price is the session's");
  assert.equal(offHoursNote(728.11, 728.11, false), null, "no trade since the close: nothing to label");
  assert.equal(offHoursNote(null, 728.11, false), null);
  assert.equal(offHoursNote(723.29, null, false), null, "no regular close known: say nothing rather than guess");
});
