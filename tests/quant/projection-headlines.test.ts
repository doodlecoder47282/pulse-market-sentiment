import { test } from "node:test";
import assert from "node:assert/strict";
import { projectionHeadlines } from "../../shared/projectionHeadlines";

test("one short line per reading, in a fixed order", () => {
  const h = projectionHeadlines({
    earnings: { date: "2026-12-14", timingLabel: "After close", typicalPct: 12.6 },
    sides: { state: "ok", expiry: "2026-12-09", downPct: -3.1, upPct: 2.1 },
    gamma: { tiltPct: -39, sharePct: 16.4 },
    sector: { fund: "SMH", name: "semiconductors", beta: 1.03, n: 60 },
  });
  assert.deepEqual(h.map((x) => x.key), ["earnings", "sides", "gamma", "sector"]);
  assert.equal(h[0].text, "Earnings Dec 14, 2026 (after close): options price a typical move of about 12.6% for it, up or down.");
  assert.equal(h[1].text, "By Dec 9, 2026, options price a 1 in 10 move of 3.1% down against 2.1% up: the down side is priced wider.");
  assert.equal(h[2].text, "Option positioning (a model): leans to the put side, large against a day's trading.");
  assert.equal(h[3].text, "Moved about 1.03% for each 1% in SMH (semiconductors) over the last 60 sessions.");
});

test("readings with no figure give no headline or say so", () => {
  assert.deepEqual(projectionHeadlines({}), []);
  assert.match(projectionHeadlines({ sides: { state: "unknown", expiry: "2026-12-09", downPct: null, upPct: null } })[0].text, /not read for this expiration/);
  assert.match(projectionHeadlines({ earnings: { date: "2026-12-14", timingLabel: "", typicalPct: null } })[0].text, /no priced move could be read/);
  assert.equal(projectionHeadlines({ gamma: { tiltPct: 5, sharePct: null } })[0].text, "Option positioning (a model): calls and puts nearly offset.");
  assert.match(projectionHeadlines({ sides: { state: "ok", expiry: "2026-12-09", downPct: -2.0, upPct: 2.1 } })[0].text, /about even/);
});
