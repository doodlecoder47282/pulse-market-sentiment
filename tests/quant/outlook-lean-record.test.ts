// The chart Outlook card's lean has a measured record (V4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  barDay, closeToGradeAgainst, leanOutcome, leanOverdue, leanRecordOff, liveReadPrice, summarizeLeanRecord, validLeanRead,
  LEAN_RECORD_MIN_GRADED, LEAN_SETTLE_MARGIN_MS, type LeanRow,
} from "../../shared/outlookRecord";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";
import { outlookSchwabSymbol } from "../../server/outlookVerdictMath";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
// Schwab stamps a daily bar at midnight Central: 01:00 ET on the trading day.
const bar = (day: string, close: number) => ({ t: etWallToEpochMs(day, 60) / 1000, close });
const at = (day: string, minutes: number) => etWallToEpochMs(day, minutes);
const row = (o: Partial<LeanRow>): LeanRow => ({ ticker: "SPY", day: "2026-12-01", readMs: 0, direction: "BULL", score: 40, spot: 100, gradedDay: null, gradedClose: null, ...o });
const NOW = at("2026-12-02", 600);

test("a lean is graded against the next trading day's bar, never the read day's or a later day's", () => {
  const bars = [bar("2026-11-30", 99), bar("2026-12-01", 101), bar("2026-12-02", 102), bar("2026-12-03", 98)];
  assert.deepEqual(closeToGradeAgainst("2026-12-01", bars, at("2026-12-04", 600)), { day: "2026-12-02", close: 102 });
  assert.equal(closeToGradeAgainst("2026-12-01", [bar("2026-12-01", 101)], at("2026-12-03", 600)), null, "the read day's own close does not grade it");
  assert.equal(closeToGradeAgainst("2026-12-01", [bar("2026-12-03", 98)], at("2026-12-04", 600)), null, "a missing next-day bar is not replaced by a later one");
});

test("bars fetched before the close has settled hold a running price and are not used", () => {
  const bars = [bar("2026-12-01", 101), bar("2026-12-02", 105)];
  const close = at("2026-12-02", 16 * 60);
  assert.equal(closeToGradeAgainst("2026-12-01", bars, at("2026-12-02", 15 * 60 + 50)), null, "fetched at 3:50 PM");
  assert.equal(closeToGradeAgainst("2026-12-01", bars, close + 30_000), null, "fetched 30 seconds after the bell");
  assert.equal(closeToGradeAgainst("2026-12-01", bars, close + LEAN_SETTLE_MARGIN_MS - 1), null);
  assert.deepEqual(closeToGradeAgainst("2026-12-01", bars, close + LEAN_SETTLE_MARGIN_MS), { day: "2026-12-02", close: 105 });
  assert.equal(closeToGradeAgainst("2026-12-01", bars, 0), null, "bars with no fetch time grade nothing");
});

test("a Friday lean waits for Monday's close; bad bars are skipped; a midnight-UTC stamp stays on its day", () => {
  const bars = [bar("2026-12-04", 100), { t: NaN, close: 5 }, { t: bar("2026-12-07", 0).t, close: 0 }, bar("2026-12-07", 97)];
  assert.equal(closeToGradeAgainst("2026-12-04", bars, at("2026-12-06", 720)), null);
  assert.deepEqual(closeToGradeAgainst("2026-12-04", bars, at("2026-12-07", 16 * 60 + 21)), { day: "2026-12-07", close: 97 });
  assert.equal(barDay(Date.UTC(2026, 11, 2) / 1000), "2026-12-02");
  assert.equal(barDay(bar("2026-12-02", 1).t), "2026-12-02");
});

test("the price at the read must be a fresh quote timed inside the regular session", () => {
  const now = at("2026-12-01", 9 * 60 + 30) + 5_000; // 9:30:05 AM
  assert.equal(liveReadPrice(100, now - 2_000, now), true);
  assert.equal(liveReadPrice(100, at("2026-12-01", 9 * 60 + 29), now), false, "a pre-open quote is not the session's price");
  assert.equal(liveReadPrice(100, at("2026-12-01", 10 * 60), at("2026-12-01", 10 * 60 + 3)), false, "three minutes old");
  assert.equal(liveReadPrice(100, null, now), false, "no quote time: not recorded");
  assert.equal(liveReadPrice(0, now, now), false);
  assert.equal(liveReadPrice(100, at("2026-12-01", 16 * 60 + 1), at("2026-12-01", 16 * 60 + 1)), false, "after the close");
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
  assert.match(summarizeLeanRecord("SPY", [], NOW).sentence, /^Not measured yet: nothing has been recorded for this ticker/);
  const s = summarizeLeanRecord("SPY", [row({ direction: "NEUTRAL" }), row({ day: "2026-12-02" })], NOW);
  assert.equal(s.sentence, "Not measured yet: 2 sessions recorded, 1 with no lean, 1 waiting for the next close, none graded.");
  assert.equal(s.graded, 0);
  assert.equal(s.firstDay, "2026-12-01");
});

test("under the minimum the card gives counts and no percentage", () => {
  const rows = [row({ gradedClose: 101 }), row({ day: "2026-12-02", gradedClose: 99 }), row({ day: "2026-12-03", direction: "BEAR", gradedClose: 98 }), row({ day: "2026-12-04", direction: "NEUTRAL" })];
  const s = summarizeLeanRecord("SPY", rows, NOW);
  assert.equal(s.sentence, `Lean record: right 2 of 3, too few to read (a percentage is shown from ${LEAN_RECORD_MIN_GRADED}): bullish 1 of 2, bearish 1 of 1; of the other sessions, 1 with no lean.`);
  assert.doesNotMatch(s.sentence, /%/);
  assert.deepEqual([s.graded, s.right, s.noLeanDays, s.pending], [3, 2, 1, 0]);
});

test("from the minimum a percentage is shown, always beside its count", () => {
  const rows: LeanRow[] = [];
  for (let i = 0; i < LEAN_RECORD_MIN_GRADED; i++) rows.push(row({ day: `2027-01-${String(i + 1).padStart(2, "0")}`, gradedClose: i < 12 ? 101 : 99 }));
  const s = summarizeLeanRecord("SPY", rows, NOW);
  assert.equal(s.sentence, "Lean record: right 12 of 20 (60%): bullish 12 of 20.");
});

test("a read is recorded only with a direction, a finite score and a positive price", () => {
  assert.equal(validLeanRead({ direction: "BULL", score: 30, spot: 10 }), true);
  assert.equal(validLeanRead({ direction: "UP", score: 30, spot: 10 }), false);
  assert.equal(validLeanRead({ direction: "BULL", score: NaN, spot: 10 }), false);
  assert.equal(validLeanRead({ direction: "BULL", score: 30, spot: 0 }), false);
});

test("a lean whose grading close passed over a day ago is 'not gradable', not 'waiting'", () => {
  assert.equal(leanOverdue("2026-12-01", at("2026-12-03", 15 * 60)), false);
  assert.equal(leanOverdue("2026-12-01", at("2026-12-03", 16 * 60)), true);
  const s = summarizeLeanRecord("NDX", [row({ day: "2026-11-23" }), row({ day: "2026-12-01" })], NOW);
  assert.equal(s.sentence, "Not measured yet: 2 sessions recorded, 1 waiting for the next close, 1 not gradable (no closing price was found), none graded.");
  assert.deepEqual([s.pending, s.notGradable], [1, 1]);
});

test("off on purpose and failed are different sentences", () => {
  const all = (["demo", "unsupported", "unavailable"] as const).map((x) => leanRecordOff(x).sentence);
  assert.equal(new Set(all).size, 3);
  assert.match(all[0], /not kept in the demo edition/);
  assert.match(all[1], /not kept for this symbol/);
  assert.match(all[2], /could not be read just now/);
});

test("every cash index is asked for under its $ name, so its bars and quote exist", () => {
  for (const x of ["SPX", "NDX", "RUT", "VIX"]) assert.equal(outlookSchwabSymbol(x), `$${x}`);
  assert.equal(outlookSchwabSymbol("^GSPC"), "$SPX");
  assert.equal(outlookSchwabSymbol("QQQ"), "QQQ");
});

test("the store: one row per ticker per day, a live price only, three states, and it never throws into the build", () => {
  const st = read("server/outlookRecordStore.ts");
  assert.match(st, /PRIMARY KEY \(ticker, day\)/);
  assert.match(st, /INSERT OR IGNORE INTO outlook_leans/);
  assert.match(st, /if \(!liveReadPrice\(read\.price, read\.quoteMs, nowMs\)\) return false;/);
  assert.match(st, /return tickerSpelling\(ticker\);/, "one key per instrument however it was typed");
  assert.match(st, /if \(state !== "ok"\) return leanRecordOff\(state\);/);
  assert.match(st, /return leanRecordOff\("unavailable"\);/);
  assert.match(st, /closeToGradeAgainst\(o\.day, bars, barsFetchedAtMs\)/);
  const o = read("server/tickerOutlook.ts");
  assert.match(o, /if \(needsLeanRead\(leanKey\)\) \{/);
  assert.match(o, /price: q\?\.last \?\? null, quoteMs: q\?\.quoteTimeMs \?\? null/);
  assert.doesNotMatch(o, /recordLean\([^)]*spot[,: ]/, "the card's own spot (cached, or a bar close) is never the recorded price");
  assert.match(o, /_barsFetchedAt\.set\(symbol, barsDataMs\(resp\)\);/, "the bars' time is the response's own, not when the function ran");
  assert.match(o, /_barsFetchedAt\.set\(symbol, cached\?\.dataMs \?\? 0\);/, "a failed fetch reports the age of the copy it fell back to");
  assert.doesNotMatch(o, /_barsFetchedAt\.set\(symbol, Date\.now\(\)\)/);
  assert.doesNotMatch(o, /Neither has a measured record/);
  const c = read("client/src/components/TickerOutlookCard.tsx");
  assert.match(c, /data-testid="text-lean-record"/);
  assert.doesNotMatch(c, /no record yet/);
});
