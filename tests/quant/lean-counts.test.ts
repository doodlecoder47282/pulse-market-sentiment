// R-C4: how often each lean has been the saved one (shared/tickerLean.ts countLeans), counted, never shared out.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { countLeans, leanCountLine } from "../../shared/tickerLean";
import { FLOW_BANNED } from "../../shared/flowRead";

const r = (day: string, direction: "up" | "down" | "none") => ({ day, direction });

test("up, down, none and not made add up to the trading sessions since the first saved call", () => {
  // Wed Dec 23, Thu Dec 24 (half day), Fri Dec 25 closed, Mon Dec 28, Tue Dec 29.
  const rows = [r("2026-12-23", "up"), r("2026-12-28", "none")];
  assert.deepEqual(countLeans(rows, "2026-12-29"), { up: 1, down: 0, none: 1, notMade: 1, n: 3, since: "2026-12-23" }, "Christmas is no session, and today is not a miss while it can still be saved");
  assert.deepEqual(countLeans([...rows, r("2026-12-29", "down")], "2026-12-29"), { up: 1, down: 1, none: 1, notMade: 1, n: 4, since: "2026-12-23" });
  assert.equal(countLeans([r("2026-12-30", "up")], "2026-12-29").n, 0, "a row dated ahead is not counted");
  assert.equal(countLeans([], "2026-12-29").since, null);
});

test("the line carries n, tells not made from no lean, and gives no percentage", () => {
  const l = leanCountLine(countLeans([r("2026-12-23", "up"), r("2026-12-28", "none")], "2026-12-29"), "NVDA");
  assert.equal(l, "Saved calls for NVDA since Dec 23, 2026, on the rules in use: up 1, down 0, no lean 1, not made 1 (n=3 sessions). Not made: the ticker was not opened that session, or fewer than 4 inputs were read.");
  assert.equal(leanCountLine(countLeans([], "2026-12-29"), "NVDA"), "Saved calls for NVDA: none yet (n=0).");
  assert.doesNotMatch(l, /%/); assert.doesNotMatch(l, FLOW_BANNED);
});

test("the count reads the saved calls and writes nothing", () => {
  const src = readFileSync(new URL("../../server/tickerLean.ts", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("export function leanCounts"), src.indexOf("/** Grades this ticker's calls whose"));
  assert.ok(fn.length > 200);
  assert.doesNotMatch(fn, /INSERT|UPDATE|DELETE|getQuotes|getPriceHistory|await/);
  assert.match(readFileSync(new URL("../../client/src/components/TickerReadCard.tsx", import.meta.url), "utf8"), /ticker-lean-counts/);
});
