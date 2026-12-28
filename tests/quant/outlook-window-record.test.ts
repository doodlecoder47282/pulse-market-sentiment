// R-O4 (owner's review of 2026-12-20): the Outlook tab's week-by-week record. The rules (shared/outlookWindowRecord.ts)
// are tested here; the store (server/outlookWindowRecord.ts) is held to them by its source.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ASIDE_UNTIL_MIN, LOOK_AFTER_BUSY_MS, LOOK_EVERY_MS, MAP_WAIT_UNTIL_MIN, NO_WEEKS, WHY, levelCount, levelCountText, whyText, RECORD_RULE, boardReadyToSave, SAVE_FROM_MIN, WEEKS_LISTED, closeness, dayName, gradeLevel, gradeWindow, levelSessions, outlookRecordView, nextLookMs, saveDue, settledBars, standsAside, weekLine, weekOf, weekRowsFrom,
  type DayBar, type WeekRecord,
} from "../../shared/outlookWindowRecord";
const HIGH_TOUCH = "save-day-touch", LOW_TOUCH = "save-day-touch";
import { collarLevels, expirySummary } from "../../shared/outlook";
import { wordCount } from "../../shared/aiContext";
import { sessionCloseMs } from "../../shared/exchangeCalendar";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const et = (iso: string, hh: number, mm: number) => Date.parse(`${iso}T${String(hh + 5).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`); // EST
const bar = (date: string, low: number, high: number, close: number): DayBar => ({ date, low, high, close });
const BANNED = /\b(buy|sell|take|will|target|bias)\w*\b/i;

test("a week is saved once: at the first read of a regular session from 9:35 AM ET", () => {
  assert.equal(SAVE_FROM_MIN, 9 * 60 + 35);
  assert.equal(weekOf("2026-12-16"), "2026-12-14");
  assert.equal(weekOf("2026-12-14"), "2026-12-14");
  assert.equal(weekOf("2026-12-20"), "2026-12-14", "a Sunday belongs to the week that is ending");
  assert.equal(saveDue(et("2026-12-14", 9, 34), []), false, "before 9:35");
  assert.equal(saveDue(et("2026-12-14", 9, 35), []), true);
  assert.equal(saveDue(et("2026-12-14", 9, 35), ["2026-12-14"]), false, "this week is saved already");
  assert.equal(saveDue(et("2026-12-15", 11, 0), new Set(["2026-12-07"])), true, "Monday missed: Tuesday's first read is the week's");
  assert.equal(saveDue(et("2026-12-14", 16, 30), []), false, "after the close");
  assert.equal(saveDue(et("2026-12-19", 11, 0), []), false, "a Saturday");
  assert.equal(saveDue(et("2026-12-25", 11, 0), []), false, "a holiday");
});

test("what a save holds: each window's range once per expiry and the nearest levels with their sets, only from current reads", () => {
  const c = (expiry: string, dte: number, side: "call" | "put") => ({ expiry, dte, tYears: dte / 365, side, strike: 7330, oi: 500, iv: 0.2 });
  const expiries = expirySummary(["2026-12-18", "2026-12-24", "2027-01-15"].flatMap((d, k) => [c(d, k * 14 + 4, "call"), c(d, k * 14 + 4, "put")]), 7330);
  const board = {
    tickers: [{ symbol: "$SPX", price: 7330, quoteState: "ok", levels: [{ key: "pdh", price: 7352, label: "prior-day high 7,352" }, { key: "wallAbove", price: 7400, label: "wall above 7,400" }, { key: "pdl", price: 7301, label: "prior-day low 7,301" }] }],
    cases: { symbol: "$SPX", levelsWithoutOptions: [{ key: "pdh", price: 7352, label: "prior-day high 7,352" }, { key: "pdl", price: 7301, label: "prior-day low 7,301" }], optionsState: "ok" },
  };
  const now = et("2026-12-14", 9, 36);
  const rows = weekRowsFrom({ audit: { expiries } }, board, now)!;
  assert.equal(rows.spot, 7330);
  assert.deepEqual(rows.windows.map((w) => w.expiry), ["2026-12-18", "2026-12-24", "2027-01-15"]);
  for (const [k, w] of rows.windows.entries()) assert.ok(Math.abs((w.hi - w.lo) / 2 - expiries[k].sigmaPts!) < 1e-9, "the range the page shows");
  assert.deepEqual(rows.levels.map((l) => [l.name, l.set, l.value, l.side]), [["ceiling above", "option map", 7400, "above"], ["prior-day high", "past bars", 7352, "above"], ["max pain, Dec 18 expiry", "open interest", 7330, "at"], ["prior-day low", "past bars", 7301, "below"]]);
  assert.equal(weekRowsFrom({ stale: true, audit: { expiries } }, board, now), null, "a held chain is not this session's read");
  assert.equal(weekRowsFrom({ chainLastSession: true, audit: { expiries } }, board, now), null);
  assert.equal(weekRowsFrom({ audit: { expiries } }, { ...board, tickers: [{ ...board.tickers[0], quoteState: "stale" }] }, now), null, "a quote that is not current is not saved");
  assert.equal(weekRowsFrom({ audit: { expiries: [] } }, board, now), null);
  // The collar's live strikes are saved when they are among the nearest levels, as the face draws them.
  const withCollar = weekRowsFrom({ audit: { expiries } }, board, now, [{ price: 7340, label: "collar short call", source: "JPM collar to 2026-12-31" }])!;
  assert.ok(withCollar.levels.some((l) => l.name === "collar short call" && l.set === "collar" && l.value === 7340));
  // The save waits for the board's option map until 10:30 AM ET, then goes ahead without option levels.
  const stale = { ...board, cases: { ...board.cases, optionsState: "stale" } };
  assert.equal(MAP_WAIT_UNTIL_MIN, 10 * 60 + 30);
  assert.equal(boardReadyToSave(board, et("2026-12-14", 9, 36)), true);
  assert.equal(boardReadyToSave(stale, et("2026-12-14", 9, 36)), false);
  assert.equal(boardReadyToSave(stale, et("2026-12-14", 10, 29)), false);
  assert.equal(boardReadyToSave(stale, et("2026-12-14", 10, 30)), true);
  assert.equal(boardReadyToSave({}, et("2026-12-14", 9, 36)), false);
});

test("grading uses settled daily bars only: a bar counts once it was read 20 minutes after its close", () => {
  const bars = [bar("2026-12-14", 7290, 7350, 7340), bar("2026-12-15", 7300, 7360, 7355)];
  const close15 = sessionCloseMs("2026-12-15")!;
  assert.deepEqual(settledBars(bars, close15 + 19 * 60_000).map((b) => b.date), ["2026-12-14"]);
  assert.deepEqual(settledBars(bars, close15 + 20 * 60_000).map((b) => b.date), ["2026-12-14", "2026-12-15"]);
  assert.deepEqual(settledBars([{ date: "2026-12-14", low: NaN, high: 1, close: 1 }], close15), [], "a broken bar is not a bar");
});

test("a range is graded on its expiry's close, with how close it came and the high and low on the way", () => {
  const week = [bar("2026-12-14", 7290, 7350, 7340), bar("2026-12-15", 7300, 7392, 7355), bar("2026-12-16", 7240, 7360, 7250), bar("2026-12-17", 7245, 7300, 7290), bar("2026-12-18", 7280, 7330, 7301)];
  assert.equal(gradeWindow({ expiry: "2026-12-18" }, "2026-12-14", week.slice(0, 4)), null, "not graded before the expiry's bar has settled");
  const g = gradeWindow({ expiry: "2026-12-18" }, "2026-12-14", week)!;
  assert.deepEqual(g, { close: 7301, high: 7392, highDay: "2026-12-15", low: 7240, lowDay: "2026-12-16" }, "the save day's own bar is left out of the path");
  assert.deepEqual(closeness({ lo: 7215, hi: 7445 }, 7301), { inside: true, points: 86 });
  assert.deepEqual(closeness({ lo: 7215, hi: 7445 }, 7460), { inside: false, points: 15 });
  assert.deepEqual(closeness({ lo: 7215, hi: 7445 }, 7200), { inside: false, points: 15 });
  assert.deepEqual(closeness({ lo: 7215, hi: 7445 }, 7215), { inside: true, points: 0 });
  // A range that ends on the save day: its close, and no path (the bar cannot say what came after the save).
  assert.deepEqual(gradeWindow({ expiry: "2026-12-14" }, "2026-12-14", week), { close: 7340, high: null, highDay: null, low: null, lowDay: null });
});

test("a level is reached on the first later session whose low-to-high holds it; the save day is left out", () => {
  const week = [bar("2026-12-14", 7290, 7400, 7340), bar("2026-12-15", 7300, 7349, 7345), bar("2026-12-16", 7310, 7353, 7350), bar("2026-12-17", 7245, 7360, 7290), bar("2026-12-18", 7280, 7330, 7301)];
  assert.deepEqual(levelSessions("2026-12-14"), ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  assert.deepEqual(levelSessions("2026-12-18"), [], "saved on the week's last session: nothing left to grade on");
  assert.deepEqual(levelSessions("2026-12-22"), ["2026-12-23", "2026-12-24"], "Christmas week ends on Thursday");
  assert.equal(gradeLevel({ value: 7352, side: "above", set: "past bars" }, "2026-12-14", week.slice(0, 4)), null, "not graded until the week's last session has settled");
  assert.deepEqual(gradeLevel({ value: 7352, side: "above", set: "past bars" }, "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-16" }, "Monday's 7,400 high is the save day's and does not count");
  assert.deepEqual(gradeLevel({ value: 7250, side: "below", set: "past bars" }, "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-17" });
  assert.deepEqual(gradeLevel({ value: 7500, side: "above", set: "past bars" }, "2026-12-14", week), { outcome: "not reached", reachedDay: null });
  assert.deepEqual(gradeLevel({ value: 7340, side: "at", set: "past bars" }, "2026-12-14", week), { outcome: "not graded", reachedDay: null, why: "at-price" });
  assert.deepEqual(gradeLevel({ value: 7352, side: "above", set: "past bars" }, "2026-12-18", week), { outcome: "not reached", reachedDay: null });
  // A level the index gapped over between two sessions was passed through: reached on the day of the gap.
  const gap = [bar("2026-12-14", 7290, 7320, 7300), bar("2026-12-15", 7380, 7420, 7400), bar("2026-12-16", 7390, 7410, 7400), bar("2026-12-17", 7390, 7410, 7400), bar("2026-12-18", 7150, 7200, 7180)];
  assert.deepEqual(gradeLevel({ value: 7350, side: "above", set: "past bars" }, "2026-12-14", gap), { outcome: "reached", reachedDay: "2026-12-15" }, "gapped up over 7,350 from Monday's 7,300 close");
  assert.deepEqual(gradeLevel({ value: 7250, side: "below", set: "past bars" }, "2026-12-14", gap), { outcome: "reached", reachedDay: "2026-12-18" }, "gapped down over 7,250 on Friday");
  assert.deepEqual(gradeLevel({ value: 7450, side: "above", set: "past bars" }, "2026-12-14", gap), { outcome: "not reached", reachedDay: null });
  assert.match(RECORD_RULE, /a level gapped over between two sessions counts that day/);
  assert.match(RECORD_RULE, /waits for the option map until 10:30 AM ET/);
});

const WEEK: WeekRecord = {
  save: { week: "2026-12-14", day: "2026-12-14", savedMs: et("2026-12-14", 9, 36), spot: 7330 },
  windows: [
    { week: "2026-12-14", from: "2026-12-14", to: "2026-12-20", expiry: "2026-12-18", lo: 7215, hi: 7445, grade: { close: 7301, high: 7392, highDay: "2026-12-15", low: 7240, lowDay: "2026-12-16" } },
    { week: "2026-12-14", from: "2027-01-01", to: "2027-01-31", expiry: "2027-01-15", lo: 7000, hi: 7660, grade: null },
  ],
  levels: [
    { week: "2026-12-14", name: "prior-day high", set: "past bars", value: 7352, side: "above", expiry: null, grade: { outcome: "reached", reachedDay: "2026-12-16" } },
    { week: "2026-12-14", name: "ceiling above", set: "option map", value: 7500, side: "above", expiry: null, grade: { outcome: "not reached", reachedDay: null } },
    { week: "2026-12-14", name: "pin level", set: "option map", value: 7330, side: "at", expiry: null, grade: { outcome: "not graded", reachedDay: null, why: "at-price" } },
  ],
};

test("the record shown: counts with their n, full dates with the weekday, never a rate; nothing saved says not read", () => {
  assert.equal(NO_WEEKS, "not read: no weeks recorded yet");
  const none = outlookRecordView([]);
  assert.deepEqual([none.state, none.weeks, none.header, none.lines.length], ["ok", 0, NO_WEEKS, 0]);
  const off = outlookRecordView([], "the sample edition saves nothing");
  assert.deepEqual([off.state, off.header], ["off", "not read: no weeks recorded yet (the sample edition saves nothing)"]);
  assert.equal(dayName("2026-12-15"), "Tue, Dec 15, 2026");
  const line = weekLine(WEEK);
  assert.equal(line, "Week of Dec 14, 2026 (saved Mon, Dec 14, 2026, SPX 7,330): range to Dec 18, 2026 7,215 to 7,445: close 7,301, inside, 86 points from the nearer edge; high 7,392 on Tue, Dec 15, 2026, low 7,240 on Wed, Dec 16, 2026. range to Jan 15, 2027 7,000 to 7,660: not graded yet. Reached: prior-day high 7,352 on Wed, Dec 16, 2026. Not reached: ceiling above 7,500. Not graded: close magnet 7,330 (at the price when saved).");
  const open: WeekRecord = { ...WEEK, save: { ...WEEK.save, week: "2026-12-21", day: "2026-12-21" }, windows: [{ ...WEEK.windows[0], grade: { close: 7460, high: 7470, highDay: "2026-12-23", low: 7300, lowDay: "2026-12-22" } }], levels: [{ ...WEEK.levels[0], grade: null }] };
  const v = outlookRecordView([WEEK, open]);
  assert.equal(v.header, "2 weeks saved (n=2). Ranges: the close landed inside 1 of 2 graded (n=2). Levels: 1 of 2 reached (n=2); 1 left out (at the price when saved, its set or expiry not known, or expired before the save).");
  assert.match(v.lines[0], /^Week of Dec 21, 2026/, "newest first");
  assert.match(v.lines[0], /outside by 15 points/);
  assert.match(v.lines[0], /1 level not graded yet\./);
  assert.doesNotMatch([v.header, ...v.lines, v.rule, RECORD_RULE].join(" "), /%/, "counts, never a rate");
  assert.doesNotMatch([v.header, ...v.lines, v.rule, off.header].join(" "), BANNED);
  assert.match(outlookRecordView([{ ...WEEK, windows: [{ ...WEEK.windows[1] }], levels: [] }]).header, /Ranges: none graded yet \(n=0\)\. Levels: none settled yet \(n=0\)\./);
  const many = Array.from({ length: 9 }, (_, k) => ({ ...WEEK, save: { ...WEEK.save, week: `2026-10-${String(5 + k * 7).padStart(2, "0")}` } }));
  assert.equal(outlookRecordView(many).lines.length, WEEKS_LISTED);
});

test("the store: three SQLite tables, off in the sample edition, one save a week, grading from settled Schwab bars, a bounded timer", () => {
  const s = read("server/outlookWindowRecord.ts");
  for (const t of ["outlook_weeks", "outlook_week_windows", "outlook_week_levels"]) assert.match(s, new RegExp(`CREATE TABLE IF NOT EXISTS ${t} \\(`));
  assert.match(s, /week TEXT PRIMARY KEY/, "one save a week");
  assert.match(s, /if \(isDemo\(\)\) return outlookRecordView\(\[\], OFF_IN_DEMO\);/);
  assert.match(s, /if \(isDemo\(\)\) return "off";/);
  assert.match(s, /if \(!saveDue\(nowMs, savedWeeks\(\)\)\) return "not due";/);
  // It stands aside while a flow engine is in a pass and waits for the option map, both before the chain is asked for.
  assert.ok(s.indexOf('if (standsAside(enginesInPass(nowMs).length > 0, nowMs)) return "engines busy";') > 0 && s.indexOf("enginesInPass(nowMs)") < s.indexOf("internalJson<AuditJson>"));
  assert.ok(s.indexOf('if (!boardReadyToSave(board, nowMs)) return "waiting for the option map";') < s.indexOf("internalJson<AuditJson>"));
  assert.match(s, /then\(\(r\) => next\(nextLookMs\(r\)\)\)/);
  assert.match(s, /console\.log\(`\[outlookWeekRecord\] week of \$\{weekOf\(day\)\}: \$\{r\}`\)/, "the reason is logged");
  assert.match(s, /if \(r === "reads not current" \|\| r === "failed"\) tries\.n\+\+;/, "only a look that read the chain is counted");
  assert.match(s, /const rows = weekRowsFrom\(audit, board, nowMs, collar\);/, "the collar's live strikes are saved as the face lists them");
  assert.match(s, /internalJson<AuditJson>\(`\/api\/chain-audit\?symbol=\$\{encodeURIComponent\(SYMBOL\)\}&dte=60`\)/, "the tab's own read, not a second kind of request");
  assert.match(s, /const settled = settledBars\(bars, readAtMs\);/);
  assert.match(s, /getPriceHistory\(SYMBOL, "month", 3, "daily", 1, false, \{ endDateMs: settledEndDateMs\(nowMs\) \}\)/);
  assert.match(s, /if \(!ph\.candles\?\.length \|\| ph\.stale\) return;/, "a held copy of the bars grades nothing");
  assert.match(s, /const TRIES_A_SESSION = 3;/);
  assert.match(s, /timer\.unref\?\.\(\);/);
  assert.doesNotMatch(s, /placeOrder|sendMail|webhook/i);
});

test("a busy flow engine cannot lose the week: an uneven second look, and no standing aside from 11:00 AM ET, half days too", () => {
  assert.equal(ASIDE_UNTIL_MIN, 11 * 60);
  // A normal Monday and the half day before Christmas (close 1:00 PM ET).
  for (const day of ["2026-12-14", "2026-12-24"]) {
    assert.equal(standsAside(true, et(day, 9, 36)), true);
    assert.equal(standsAside(true, et(day, 10, 59)), true);
    assert.equal(standsAside(true, et(day, 11, 0)), false);
    assert.equal(standsAside(false, et(day, 9, 36)), false);
    assert.equal(saveDue(et(day, 11, 0), []), true, "the session is still open at the deadline");
  }
  assert.equal(saveDue(et("2026-12-24", 13, 0), []), false, "the half day has closed");
  assert.equal(nextLookMs("engines busy"), LOOK_AFTER_BUSY_MS);
  for (const r of ["not due", "failed", "waiting for the option map", "reads not current", "saved"]) assert.equal(nextLookMs(r), LOOK_EVERY_MS);
  assert.equal(LOOK_EVERY_MS % 30_000, 0, "the old fault: every look at the same point of a 30-second scan");
  assert.notEqual(LOOK_AFTER_BUSY_MS % 30_000, 0);
  // A scan every 30 seconds that runs for 20 of them, first met inside a pass: free within four more looks.
  const busy = (ms: number) => ms % 30_000 < 20_000;
  let now = et("2026-12-14", 9, 36), looks = 0;
  while (standsAside(busy(now), now)) { now += nextLookMs("engines busy"); looks++; }
  assert.ok(looks >= 1 && looks <= 4, `${looks} looks`);
  // An engine that never stops: the save goes ahead at the first look from 11:00 AM ET.
  now = et("2026-12-24", 9, 36);
  while (standsAside(true, now)) now += nextLookMs("engines busy");
  assert.ok(now >= et("2026-12-24", 11, 0) && now < et("2026-12-24", 11, 1) && saveDue(now, []));
});

// Independent review of PR #390 (2026-12-27): a wrong grade is stored for good, so both of these are pinned.
test("a level that expires is graded only up to its expiry; none left after the save day is not graded, with the reason", () => {
  // Saved Monday, Dec 14. The index touches 7,250 only on Thursday, Dec 17.
  const week = [bar("2026-12-14", 7290, 7350, 7340), bar("2026-12-15", 7300, 7349, 7345), bar("2026-12-16", 7310, 7353, 7350), bar("2026-12-17", 7245, 7360, 7290), bar("2026-12-18", 7280, 7330, 7301)];
  const pain = (expiry: string | null) => ({ value: 7250, side: "below" as const, set: "open interest", expiry });
  assert.deepEqual(gradeLevel(pain("2026-12-14"), "2026-12-14", week), { outcome: "not reached", reachedDay: null }, "Thursday's touch does not count: the level was gone by then, and Monday's low of 7,290 proves it was not reached in its life");
  assert.deepEqual(gradeLevel(pain("2026-12-16"), "2026-12-14", week), { outcome: "not reached", reachedDay: null }, "through Wednesday's expiry only");
  assert.deepEqual(gradeLevel(pain("2026-12-17"), "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-17" }, "the expiry's own session counts");
  assert.deepEqual(gradeLevel(pain("2027-01-15"), "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-17" }, "a later expiry is graded to the week's end");
  assert.deepEqual(gradeLevel(pain("2026-12-16"), "2026-12-14", week.slice(0, 3)), { outcome: "not reached", reachedDay: null }, "graded once its own last session has settled");
  assert.deepEqual(gradeLevel(pain(null), "2026-12-14", week), { outcome: "not graded", reachedDay: null, why: "no-expiry" }, "a row from before the column is never guessed at");
  // The save keeps the expiry, and the collar's roll date the same way.
  const c = (side: "call" | "put") => ({ expiry: "2026-12-14", dte: 0, tYears: 0.0005, side, strike: 7300, oi: 500, iv: 0.2 });
  const board = { tickers: [{ symbol: "$SPX", price: 7340, quoteState: "ok", levels: [] }], cases: { symbol: "$SPX", levelsWithoutOptions: [], optionsState: "ok" } };
  const rows = weekRowsFrom({ audit: { expiries: expirySummary([c("call"), c("put"), { ...c("call"), expiry: "2027-01-15", dte: 32, tYears: 32 / 365, strike: 7100 }], 7340) } }, board, et("2026-12-14", 9, 36), collarLevels({ rollDate: "2026-12-16", shortCall: 7390 }).levels)!;
  assert.deepEqual(rows.levels.filter((l) => l.expiry).map((l) => [l.name, l.expiry]), [["collar short call", "2026-12-16"], ["max pain, Dec 14 expiry", "2026-12-14"], ["max pain, Jan 15 expiry", "2027-01-15"]]);
  // The record line gives the expiry in full and says why a level is not graded.
  const rec = (l: any, grade: any): WeekRecord => ({ ...WEEK, windows: [], levels: [{ week: "2026-12-14", name: "max pain, Dec 14 expiry", value: 7250, ...l, grade }] });
  assert.match(weekLine(rec(pain("2026-12-14"), gradeLevel(pain("2026-12-14"), "2026-12-14", week))), /Not reached: expiry max pain \(Dec 14, 2026\) 7,250\./);
  const dipped = [bar("2026-12-14", 7240, 7350, 7340), ...week.slice(1)];
  assert.match(weekLine(rec(pain("2026-12-14"), gradeLevel(pain("2026-12-14"), "2026-12-14", dipped))), /Not graded: expiry max pain \(Dec 14, 2026\) 7,250 \(the save day's low got to it, and that may have been before the save\)\./);
});

test("a level the index closed at or beyond on the save day is reached that day; that day's high alone settles nothing", () => {
  // Above: Monday closes over 7,352 and never comes back to it.
  const up = [bar("2026-12-14", 7330, 7380, 7370), bar("2026-12-15", 7375, 7400, 7390), bar("2026-12-16", 7380, 7410, 7400), bar("2026-12-17", 7390, 7420, 7410), bar("2026-12-18", 7400, 7430, 7420)];
  assert.deepEqual(gradeLevel({ value: 7352, side: "above", set: "past bars" }, "2026-12-14", up), { outcome: "reached", reachedDay: "2026-12-14" });
  assert.deepEqual(gradeLevel({ value: 7370, side: "above", set: "past bars" }, "2026-12-14", up), { outcome: "reached", reachedDay: "2026-12-14" }, "at the close exactly");
  const down = up.map((b) => bar(b.date, 14660 - b.high, 14660 - b.low, 14660 - b.close));
  assert.deepEqual(gradeLevel({ value: 7308, side: "below", set: "past bars" }, "2026-12-14", down), { outcome: "reached", reachedDay: "2026-12-14" });
  // Monday's high alone (7,380) may have come before the save: it proves neither reached nor not reached.
  const wick = [bar("2026-12-14", 7300, 7380, 7320), ...["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].map((d) => bar(d, 7300, 7338, 7320))];
  assert.deepEqual(gradeLevel({ value: 7375, side: "above", set: "past bars" }, "2026-12-14", wick), { outcome: "not graded", reachedDay: null, why: HIGH_TOUCH });
  assert.deepEqual(gradeLevel({ value: 7381, side: "above", set: "past bars" }, "2026-12-14", wick), { outcome: "not reached", reachedDay: null }, "no bar of the week got there");
  assert.deepEqual(gradeLevel({ value: 7300, side: "below", set: "past bars" }, "2026-12-14", [bar("2026-12-14", 7295, 7380, 7320), ...wick.slice(1).map((b) => bar(b.date, 7310, b.high, b.close))]), { outcome: "not graded", reachedDay: null, why: LOW_TOUCH });
  // Saved on the week's last session, or on the level's expiry: the close still settles it when it is at or beyond.
  assert.deepEqual(gradeLevel({ value: 7415, side: "above", set: "past bars" }, "2026-12-18", up), { outcome: "reached", reachedDay: "2026-12-18" });
  assert.deepEqual(gradeLevel({ value: 7352, side: "above", set: "open interest", expiry: "2026-12-14" }, "2026-12-14", up), { outcome: "reached", reachedDay: "2026-12-14" });
  assert.equal(gradeLevel({ value: 7352, side: "above", set: "past bars" }, "2026-12-14", up.slice(1)), null, "without the save day's bar there is no grade yet");
  assert.match(RECORD_RULE, /reached when the save day's close, or a later session, got to it/);
  assert.match(RECORD_RULE, /its touch may have come before the save/);
});

test("the store: the expiry and the reason are saved and read back, and a table from before those columns keeps its rows", async () => {
  const s = read("server/outlookWindowRecord.ts");
  assert.match(s, /l\.run\(week, x\.name, x\.set, x\.value, x\.side, x\.expiry\);/);
  assert.match(s, /side: x\.side, expiry: x\.expiry \?\? null,/);
  assert.match(s, /gl\.run\(g\.outcome, g\.reachedDay, g\.why \?\? null, w\.save\.week, l\.name, l\.value\)/);
  // The module's own statements, run on a real SQLite table in its first form.
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE outlook_week_levels (week TEXT NOT NULL, name TEXT NOT NULL, level_set TEXT NOT NULL, value REAL NOT NULL, side TEXT NOT NULL, outcome TEXT, reached_day TEXT, PRIMARY KEY (week, name, value))");
  db.exec("INSERT INTO outlook_week_levels VALUES ('2026-12-14', 'max pain, Dec 14 expiry', 'open interest', 7250, 'below', NULL, NULL)");
  const create = s.slice(s.indexOf("sqlite.exec(`") + 13, s.indexOf("`);"));
  const migrate = s.slice(s.indexOf("{\n  const have"), s.indexOf("\n}", s.indexOf("const have")) + 2).replace(/ as \{ name: string \}\[\]/, "");
  for (let run = 0; run < 2; run++) { db.exec(create); new Function("sqlite", migrate)(db); }
  const row = db.prepare("SELECT * FROM outlook_week_levels").get() as any;
  assert.deepEqual([row.name, row.value, row.expiry, row.why], ["max pain, Dec 14 expiry", 7250, null, null], "the old row is kept, twice over");
  db.prepare("INSERT OR IGNORE INTO outlook_week_levels (week, name, level_set, value, side, expiry) VALUES (?, ?, ?, ?, ?, ?)").run("2026-12-21", "max pain, Dec 21 expiry", "open interest", 7300, "below", "2026-12-21");
  assert.equal((db.prepare("SELECT expiry FROM outlook_week_levels WHERE week = '2026-12-21'").get() as any).expiry, "2026-12-21");
});

// Coordinator's decision, 2026-12-27: a level is graded no further than the last expiry it was worked out from.
test("a level of a same-day option map is settled by the save day alone: its close, and what its high or low proves", () => {
  // Monday touches 7,380 and closes 7,340; the ceiling at 7,360 is passed on Tuesday, when Monday's map is gone.
  const week = [bar("2026-12-14", 7290, 7380, 7340), bar("2026-12-15", 7345, 7390, 7385), bar("2026-12-16", 7380, 7410, 7400), bar("2026-12-17", 7390, 7420, 7410), bar("2026-12-18", 7400, 7430, 7420)];
  const map = (value: number, side: "above" | "below", expiry: string | null) => ({ value, side, set: "option map", expiry });
  assert.deepEqual(gradeLevel(map(7360, "above", "2026-12-14"), "2026-12-14", week), { outcome: "not graded", reachedDay: null, why: HIGH_TOUCH }, "Monday's high of 7,380 passed it; Tuesday is not asked: the map had expired");
  assert.deepEqual(gradeLevel(map(7400, "above", "2026-12-14"), "2026-12-14", [bar("2026-12-14", 7290, 7340, 7320), ...week.slice(1)]), { outcome: "not reached", reachedDay: null }, "the day's high was 7,340: proven, though Wednesday trades at 7,400");
  assert.deepEqual(gradeLevel(map(7335, "above", "2026-12-14"), "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-14" }, "Monday closed over it");
  assert.deepEqual(gradeLevel(map(7345, "below", "2026-12-14"), "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-14" });
  // Every price against the day's 7,290 to 7,380 and 7,340 close: reached by the close, unknown inside the range, proven outside it.
  for (let v = 7000; v <= 7700; v += 5) {
    assert.equal(gradeLevel(map(v, "above", "2026-12-14"), "2026-12-14", week)!.outcome, v <= 7340 ? "reached" : v <= 7380 ? "not graded" : "not reached");
    assert.equal(gradeLevel(map(v, "below", "2026-12-14"), "2026-12-14", week)!.outcome, v >= 7340 ? "reached" : v >= 7290 ? "not graded" : "not reached");
  }
  // A set that runs longer: through its own last expiry, capped at the week's end.
  assert.deepEqual(gradeLevel(map(7395, "above", "2026-12-15"), "2026-12-14", week), { outcome: "not reached", reachedDay: null });
  assert.deepEqual(gradeLevel(map(7395, "above", "2026-12-18"), "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-16" });
  assert.deepEqual(gradeLevel(map(7500, "above", "2027-01-15"), "2026-12-14", week), { outcome: "not reached", reachedDay: null }, "capped at the week's end");
  // What is not known is not graded, with the reason, even where the price was plainly passed.
  assert.deepEqual(gradeLevel(map(7360, "above", null), "2026-12-14", week), { outcome: "not graded", reachedDay: null, why: "no-expiry" });
  assert.deepEqual(gradeLevel({ value: 7360, side: "above", set: "collar", expiry: null }, "2026-12-14", week), { outcome: "not graded", reachedDay: null, why: "no-expiry" });
  assert.deepEqual(gradeLevel({ value: 7360, side: "above", set: "something else", expiry: null }, "2026-12-14", week), { outcome: "not graded", reachedDay: null, why: "no-set" });
  assert.deepEqual(gradeLevel(map(7335, "above", "2026-12-11"), "2026-12-14", week), { outcome: "not graded", reachedDay: null, why: "expired" });
  // A level from past bars has no expiry and is graded through the week.
  assert.deepEqual(gradeLevel({ value: 7360, side: "above", set: "past bars", expiry: null }, "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-15" });
});

test("the option map's expiry comes from the map, through the board, to the saved row; an unknown one stays unknown", () => {
  const c = (side: "call" | "put") => ({ expiry: "2027-01-15", dte: 32, tYears: 32 / 365, side, strike: 7100, oi: 500, iv: 0.2 });
  const audit = { audit: { expiries: expirySummary([c("call"), c("put")], 7330) } };
  const board = (extra: object) => ({ tickers: [{ symbol: "$SPX", price: 7330, quoteState: "ok", levels: [{ key: "wallAbove", price: 7400, label: "wall above 7,400" }, { key: "pdl+magnetBelow", price: 7290, label: "prior-day low 7,290 + magnet below 7,290" }] }], cases: { symbol: "$SPX", levelsWithoutOptions: [{ key: "pdh", price: 7352, label: "prior-day high 7,352" }], optionsState: "ok", ...extra } });
  const saved = (extra: object) => Object.fromEntries(weekRowsFrom(audit, board(extra), et("2026-12-14", 9, 36))!.levels.map((l) => [l.name, l.expiry]));
  assert.deepEqual(saved({ optionsExpiry: "2026-12-14" }), { "ceiling above": "2026-12-14", "prior-day high": null, "floor below": "2026-12-14", "max pain, Jan 15 expiry": "2027-01-15" });
  assert.equal(saved({ optionsExpiry: "2026-12-16" })["ceiling above"], "2026-12-16", "the map's own expiry, not the save day's date");
  assert.equal(saved({})["ceiling above"], null);
  assert.equal(saved({ optionsExpiry: "today" })["ceiling above"], null);
  const desk = read("server/deskBoard.ts");
  assert.match(desk, /expiry: map\.expiry \?\? null/);
  assert.match(desk, /optionsExpiry: opt\.expiry \?\? null/);
});

test("the rule is said in RECORD_RULE and in the Details before any week is saved, and ungraded touches widen the count to a range", () => {
  assert.match(RECORD_RULE, /no further than the last expiry it was worked out from/);
  assert.match(RECORD_RULE, /no later session is asked/);
  assert.match(RECORD_RULE, /between two counts: the low one is what the bars prove, the high one adds the levels not graded because of a save-day touch/);
  assert.equal(outlookRecordView([]).rule, RECORD_RULE);
  const o = read("client/src/components/outlook/OutlookCards.tsx");
  assert.doesNotMatch(o, /weekRecordView\.weeks > 0/, "the rule does not wait for a first week");
  const lv = (outcome: "reached" | "not reached" | "not graded") => ({ week: "2026-12-14", name: "ceiling above", set: "option map", value: 7400, side: "above" as const, expiry: "2026-12-14", grade: { outcome, reachedDay: outcome === "reached" ? "2026-12-14" : null, ...(outcome === "not graded" ? { why: HIGH_TOUCH } : {}) } });
  const v = outlookRecordView([{ ...WEEK, windows: [], levels: [lv("reached"), lv("not graded"), lv("not graded"), lv("not reached")] }]);
  assert.match(v.header, /Levels: between 1 and 3 of 4 reached \(n=4\)\.$/);
  const none = outlookRecordView([{ ...WEEK, windows: [], levels: [lv("not graded")] }]);
  assert.match(none.header, /Levels: between 0 and 1 of 1 reached \(n=1\)\.$/);
});

test("random walks: a stored grade is never wrong, and same-day levels can come out either way", () => {
  // Minute steps over a week; the save is five minutes into Monday. The truth is read from the path after the save,
  // inside the level's life; the grade sees daily bars only.
  let seed = 20261227; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  const tally: Record<string, Record<string, number>> = { same: { reached: 0, "not reached": 0, "not graded": 0, truth: 0, n: 0 }, week: { reached: 0, "not reached": 0, "not graded": 0, truth: 0, n: 0 } };
  for (let run = 0; run < 1500; run++) {
    let p = 7300; let saveAt = 0; const paths: number[][] = [];
    for (let d = 0; d < 5; d++) {
      if (d) p += gauss() * 18; // the overnight gap
      const path = [p];
      for (let m = 1; m <= 390; m++) { p += gauss() * 2.6; path.push(p); if (d === 0 && m === 5) saveAt = p; }
      paths.push(path);
    }
    const bars = paths.map((x, d) => bar(days[d], Math.min(...x), Math.max(...x), x[390]));
    // The six levels of this week as the record counts them: the true count is always inside the range.
    const saved: Record<string, any[]> = { same: [], week: [] }, hits: Record<string, number> = { same: 0, week: 0 };
    for (let k = 0; k < 6; k++) {
      const side = k % 2 ? "above" as const : "below" as const, value = saveAt + (side === "above" ? 1 : -1) * (8 + rnd() * 90);
      for (const [life, expiry, set] of [["same", days[0], "option map"], ["week", null, "past bars"]] as const) {
        const after = life === "same" ? paths[0].slice(5) : [...paths[0].slice(5), ...paths.slice(1).flat()];
        const truth = after.some((x) => (side === "above" ? x >= value : x <= value));
        const g = gradeLevel({ value, side, set, expiry }, days[0], bars)!;
        saved[life].push({ grade: g }); if (truth) hits[life]++;
        const t = tally[life]; t.n++; t[g.outcome]++; if (truth) t.truth++;
        if (g.outcome === "not reached") assert.equal(truth, false, `${life} run ${run}: hit after the save but stored "not reached"`);
        if (g.outcome === "reached") assert.equal(truth, true, `${life} run ${run}: never hit after the save but stored "reached"`);
      }
    }
    for (const life of ["same", "week"]) {
      const c = levelCount(saved[life]);
      assert.deepEqual([c.n, c.leftOut], [6, 0]);
      assert.ok(c.low <= hits[life] && hits[life] <= c.high, `${life} run ${run}: ${hits[life]} truly reached, shown between ${c.low} and ${c.high}`);
    }
  }
  for (const life of ["same", "week"]) {
    const t = tally[life], low = t.reached, high = t.reached + t["not graded"];
    assert.ok(t.reached > 200 && t["not reached"] > 200, `${life}: both outcomes happen ${JSON.stringify(t)}`);
    assert.ok(low <= t.truth && t.truth <= high, `${life}: the true count over every walk is inside the range`);
    console.log(`RECORD WALK ${life}: n=${t.n}, truly reached ${t.truth}, shown between ${low} and ${high}`);
  }
});

test("the count of levels: a range when touches are ungraded, one number when none is, and what cannot be asked is left out and counted", () => {
  const g = (outcome: string, why?: string) => ({ grade: { outcome, reachedDay: null, ...(why ? { why } : {}) } }) as any;
  const hit = { grade: { outcome: "reached", reachedDay: "2026-12-16" } } as any, miss = g("not reached"), high = g("not graded", HIGH_TOUCH), low = g("not graded", LOW_TOUCH), open = { grade: null } as any;
  assert.deepEqual(levelCount([hit, miss, high, low, open]), { low: 1, high: 3, n: 4, leftOut: 0 }, "a level still waiting for its bars is not in n");
  assert.equal(levelCountText(levelCount([hit, miss, high, low, open])), "between 1 and 3 of 4 reached (n=4)");
  assert.equal(levelCountText(levelCount([hit, miss, miss])), "1 of 3 reached (n=3)");
  assert.equal(levelCountText(levelCount([open])), "none settled yet (n=0)");
  for (const why of ["no-set", "no-expiry", "expired", "at-price"]) assert.deepEqual(levelCount([hit, g("not graded", why)]), { low: 1, high: 1, n: 1, leftOut: 1 }, why);
  assert.equal(levelCountText(levelCount([hit, g("not graded", "no-set")])), "1 of 1 reached (n=1); 1 left out (at the price when saved, its set or expiry not known, or expired before the save)");
  // The whole short record, in its longest form, is within a card's 40 words.
  const big = Array.from({ length: 12 }, (_, k) => ({ ...WEEK, save: { ...WEEK.save, week: `w${k}` }, levels: [hit, miss, high, g("not graded", "no-set")].map((x) => ({ ...WEEK.levels[0], ...x })) }));
  const text = outlookRecordView(big as any).header;
  assert.match(text, /Levels: between 12 and 24 of 36 reached \(n=36\); 12 left out/);
  assert.ok(wordCount(text) <= 40, `${wordCount(text)} words: ${text}`);
});

test("why a level is not graded is stored as a short code and shown as a sentence; only the touch code widens the range", () => {
  assert.deepEqual(Object.keys(WHY).sort(), ["at-price", "expired", "no-expiry", "no-set", "save-day-touch"]);
  assert.equal(whyText("save-day-touch", "above"), "the save day's high got to it, and that may have been before the save");
  assert.equal(whyText("save-day-touch", "below"), "the save day's low got to it, and that may have been before the save");
  assert.equal(whyText("at-price", "at"), "at the price when saved");
  assert.equal(whyText("something new", "above"), "reason not known", "a code this version does not know is said so");
  const count = (why: string) => levelCount([{ grade: { outcome: "not graded", reachedDay: null, why: why as any } }]);
  for (const code of Object.keys(WHY)) assert.deepEqual(count(code), code === "save-day-touch" ? { low: 0, high: 1, n: 1, leftOut: 0 } : { low: 0, high: 0, n: 0, leftOut: 1 }, code);
  for (const w of Object.keys(WHY)) assert.doesNotMatch(whyText(w, "above"), BANNED);
});

test("a range is graded only when every trading day from the save to its expiry has a settled bar", () => {
  // The review's case: Wednesday holds the week's high of 7,500. Without its bar a high of 7,345 was stored for good.
  const week = [bar("2026-12-14", 7290, 7350, 7340), bar("2026-12-15", 7300, 7345, 7330), bar("2026-12-16", 7310, 7500, 7340), bar("2026-12-17", 7245, 7340, 7290), bar("2026-12-18", 7280, 7330, 7301)];
  assert.equal(gradeWindow({ expiry: "2026-12-18" }, "2026-12-14", week.filter((b) => b.date !== "2026-12-16")), null, "one middle bar missing: wait");
  for (const d of ["2026-12-15", "2026-12-17", "2026-12-18"]) assert.equal(gradeWindow({ expiry: "2026-12-18" }, "2026-12-14", week.filter((b) => b.date !== d)), null, d);
  assert.deepEqual(gradeWindow({ expiry: "2026-12-18" }, "2026-12-14", week), { close: 7301, high: 7500, highDay: "2026-12-16", low: 7245, lowDay: "2026-12-17" });
  // Past the week's end too, and no weekend or holiday is waited for (Christmas Day, Friday, Dec 25).
  const next = [...week, bar("2026-12-21", 7290, 7320, 7300), bar("2026-12-22", 7290, 7600, 7310), bar("2026-12-23", 7290, 7320, 7300), bar("2026-12-24", 7290, 7320, 7300), bar("2026-12-28", 7290, 7320, 7305)];
  assert.equal(gradeWindow({ expiry: "2026-12-28" }, "2026-12-14", next.filter((b) => b.date !== "2026-12-22")), null, "a day missing in a later week");
  assert.deepEqual(gradeWindow({ expiry: "2026-12-28" }, "2026-12-14", next), { close: 7305, high: 7600, highDay: "2026-12-22", low: 7245, lowDay: "2026-12-17" });
});
