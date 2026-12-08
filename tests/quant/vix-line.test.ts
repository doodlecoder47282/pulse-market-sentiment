// The VIX line under the Today card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vixLine } from "../../shared/vixLine";

test("the one-day range is VIX x VVIX / 100 / sqrt(252) either way", () => {
  const v = vixLine({ vix: 20.9, vvix: 101 });
  assert.equal(v.state, "ok");
  assert.ok(Math.abs(v.move! - 20.9 * 1.01 / Math.sqrt(252)) < 1e-12);
  // The friend's sheet for 2026-12-01: 20.90, range 19.57 to 22.23.
  assert.ok(Math.abs(v.low! - 19.57) < 0.01 && Math.abs(v.high! - 22.23) < 0.01, `${v.low} ${v.high}`);
  assert.equal(v.sentence, "VIX 20.90. VVIX 101.0 (the 30-day implied volatility of VIX options), scaled to one trading day, is about 1.33 points: roughly 19.57 to 22.23. A rough one-standard-deviation band, not a limit; it describes VIX futures, and the VIX itself often moves more.");
  assert.doesNotMatch(v.sentence, /one day in three|price a typical/);
});

test("no VVIX: the level without a range, and why; no VIX: said as no reading", () => {
  const a = vixLine({ vix: 20.67, vvix: null });
  assert.equal(a.state, "no_range");
  assert.equal(a.sentence, "VIX 20.67. No one-day band: VVIX, which it is worked out from, has no reading.");
  for (const bad of [null, undefined, 0, NaN, -3]) assert.equal(vixLine({ vix: bad as any, vvix: 100 }).state, "unavailable");
  assert.equal(vixLine({ vix: 20, vvix: 0 }).state, "no_range");
});

test("a stale quote is said; no rule-of-thumb reading is given", () => {
  assert.match(vixLine({ vix: 20, vvix: 100, stale: true }).sentence, / The quote is not current\.$/);
  assert.doesNotMatch(vixLine({ vix: 20, vvix: 100, stale: null }).sentence, /not current/);
  assert.doesNotMatch(vixLine({ vix: 20, vvix: 100 }).sentence, /chop|downside|upside|bull|bear|expect/i);
});

test("loading says nothing; a failed page read is not blamed on a source; outside the session the readings are named as the last session's", () => {
  assert.equal(vixLine({ vix: null, vvix: null, loading: true }).sentence, "");
  assert.equal(vixLine({ vix: null, vvix: null, loading: true }).state, "loading");
  assert.equal(vixLine({ vix: null, vvix: null, failed: true }).sentence, "VIX: not available just now (the page's market read failed).");
  assert.equal(vixLine({ vix: null, vvix: 100 }).sentence, "VIX: no reading just now.");
  assert.match(vixLine({ vix: 20, vvix: 100, sessionOpen: false }).sentence, / Market closed: these are the last session's readings\.$/);
  assert.doesNotMatch(vixLine({ vix: 20, vvix: 100, sessionOpen: true }).sentence, /Market closed/);
});

test("the line is on the Signals tab under the Today card, from values the page already has", () => {
  const d = readFileSync(new URL("../../client/src/pages/dashboard.tsx", import.meta.url), "utf8");
  assert.match(d, /data-testid="today-vix-line"/);
  assert.match(d, /vix: vol\.vix\.value, vvix: vol\.vvix\.value, stale: vol\.vix\.stale === true \|\| vol\.vvix\.stale === true,/);
  assert.match(d, /loading: isLoading, failed: isError && !data,/);
  assert.match(d, /return line\.sentence \? <div /, "nothing is drawn while loading");
  // Straight alpha (owner, 2026-12-08): the line is short on screen ("VIX 18.40 · 1-day band ..."), with "closed"
  // and "not current" as chips; the sentence is in its Details, word for word.
  const card = readFileSync(new URL("../../client/src/components/VixLineCard.tsx", import.meta.url), "utf8");
  assert.match(card, /lines=\{line\.state === "ok" \|\| line\.state === "no_range" \? \[line\.sentence\] : \[\]\}/);
});
