// The chart Outlook card's lean has a measured record (V4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  closeToGradeAgainst, leanOutcome, summarizeLeanRecord, validLeanRead, LEAN_RECORD_MIN_GRADED, type LeanRow,
} from "../../shared/outlookRecord";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
// Schwab stamps a daily bar at midnight Central: 01:00 ET on the trading day.
const bar = (day: string, close: number) => ({ t: etWallToEpochMs(day, 60) / 1000, close });
const at = (day: string, minutes: number) => etWallToEpochMs(day, minutes);
const row = (o: Partial<LeanRow>): LeanRow => ({ ticker: "SPY", day: "2026-12-01", readMs: 0, direction: "BULL", score: 40, spot: 100, gradedDay: null, gradedClose: null, ...o });

test("a lean is graded against the first finished session after the read day, never the read day itself", () => {
  const bars = [bar("2026-11-30", 99), bar("2026-12-01", 101), bar("2026-12-02", 102), bar("2026-12-03", 98)];
  assert.deepEqual(closeToGradeAgainst("2026-12-01", bars, at("2026-12-04", 600)), { day: "2026-12-02", close: 102 });
  assert.equal(closeToGradeAgainst("2026-12-01", [bar("2026-12-01", 101)], at("2026-12-01", 16 * 60 + 5)), null, "the read day's own close does not grade it");
});

test("a bar for a session still open is a running price, not a close", () => {
  const bars = [bar("2026-12-01", 101), bar("2026-12-02", 105)];
  assert.equal(closeToGradeAgainst("2026-12-01", bars, at("2026-12-02", 15 * 60 + 59)), null);
  assert.deepEqual(closeToGradeAgainst("2026-12-01", bars, at("2026-12-02", 16 * 60)), { day: "2026-12-02", close: 105 });
});

test("a Friday lean waits for Monday's close; bad bars are skipped", () => {
  const bars = [bar("2026-12-04", 100), { t: NaN, close: 5 }, { t: bar("2026-12-07", 0).t, close: 0 }, bar("2026-12-07", 97)];
  assert.equal(closeToGradeAgainst("2026-12-04", bars, at("2026-12-06", 720)), null);
  assert.deepEqual(closeToGradeAgainst("2026-12-04", bars, at("2026-12-07", 16 * 60 + 1)), { day: "2026-12-07", close: 97 });
});

test("right and not right: bullish needs a higher close, bearish a lower one, and an unchanged close is not right", () => {
  assert.equal(leanOutcome({ direction: "BULL", spot: 100, gradedClose: 100.01 }), "right");
  assert.equal(leanOutcome({ direction: "BULL", spot: 100, gradedClose: 100 }), "not right");
  assert.equal(leanOutcome({ direction: "BEAR", spot: 100, gradedClose: 99.99 }), "right");
  assert.equal(leanOutcome({ direction: "BEAR", spot: 100, gradedClose: 100 }), "not right");
  assert.equal(leanOutcome({ direction: "BULL", spot: 100, gradedClose: null }), "pending");
  assert.equal(leanOutcome({ direction: "NEUTRAL", spot: 100, gradedClose: 120 }), "no lean");
});

test("nothing recorded, and recorded but not graded, both say 'Not measured yet' with their counts", () => {
  assert.match(summarizeLeanRecord("SPY", []).sentence, /^Not measured yet: no lean has been recorded/);
  const s = summarizeLeanRecord("SPY", [row({ direction: "NEUTRAL" }), row({ day: "2026-12-02" })]);
  assert.equal(s.sentence, "Not measured yet: 2 sessions recorded, 1 with no lean, 1 waiting for the next close, none graded.");
  assert.equal(s.graded, 0);
  assert.equal(s.firstDay, "2026-12-01");
});

test("under the minimum the card gives counts and no percentage", () => {
  const rows = [row({ gradedClose: 101 }), row({ day: "2026-12-02", gradedClose: 99 }), row({ day: "2026-12-03", direction: "BEAR", gradedClose: 98 }), row({ day: "2026-12-04", direction: "NEUTRAL" })];
  const s = summarizeLeanRecord("SPY", rows);
  assert.equal(s.sentence, `Lean record: right 2 of 3, too few to read (a percentage is shown from ${LEAN_RECORD_MIN_GRADED}): bullish 1 of 2, bearish 1 of 1; 1 session with no lean.`);
  assert.doesNotMatch(s.sentence, /%/);
  assert.deepEqual([s.graded, s.right, s.noLeanDays, s.pending], [3, 2, 1, 0]);
});

test("from the minimum a percentage is shown, always beside its count", () => {
  const rows: LeanRow[] = [];
  for (let i = 0; i < LEAN_RECORD_MIN_GRADED; i++) rows.push(row({ day: `2027-01-${String(i + 1).padStart(2, "0")}`, gradedClose: i < 12 ? 101 : 99 }));
  const s = summarizeLeanRecord("SPY", rows);
  assert.equal(s.sentence, "Lean record: right 12 of 20 (60%): bullish 12 of 20.");
});

test("a read is recorded only with a direction, a finite score and a positive price", () => {
  assert.equal(validLeanRead({ direction: "BULL", score: 30, spot: 10 }), true);
  assert.equal(validLeanRead({ direction: "UP", score: 30, spot: 10 }), false);
  assert.equal(validLeanRead({ direction: "BULL", score: NaN, spot: 10 }), false);
  assert.equal(validLeanRead({ direction: "BULL", score: 30, spot: 0 }), false);
});

test("the store records in the regular session only, first read of the day, and never throws into the build", () => {
  const st = read("server/outlookRecordStore.ts");
  assert.match(st, /PRIMARY KEY \(ticker, day\)/);
  assert.match(st, /INSERT OR IGNORE INTO outlook_leans/);
  assert.match(st, /read\.headlines > 0 && read\.spot != null && isRegularSessionOpen\(nowMs\)/);
  assert.match(st, /editionFromEnv\(\) === "demo"/);
  assert.match(st, /\} catch \{\s*return null;/);
  const o = read("server/tickerOutlook.ts");
  assert.match(o, /recordAndSummarizeLean\(t, \{ direction: verdict\.direction, score: alpha\.rollup\.composite, spot, headlines: scoredHeadlines \}, bars\)/);
  const c = read("client/src/components/TickerOutlookCard.tsx");
  assert.match(c, /data-testid="text-lean-record"/);
  assert.doesNotMatch(c, /no record yet/);
});
