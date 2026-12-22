// R-O4 (owner's review of 2026-12-20): the Outlook tab's week-by-week record. The rules (shared/outlookWindowRecord.ts)
// are tested here; the store (server/outlookWindowRecord.ts) is held to them by its source.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ASIDE_UNTIL_MIN, LOOK_AFTER_BUSY_MS, LOOK_EVERY_MS, MAP_WAIT_UNTIL_MIN, NO_WEEKS, RECORD_RULE, boardReadyToSave, SAVE_FROM_MIN, WEEKS_LISTED, closeness, dayName, gradeLevel, gradeWindow, levelSessions, outlookRecordView, nextLookMs, saveDue, settledBars, standsAside, weekLine, weekOf, weekRowsFrom,
  type DayBar, type WeekRecord,
} from "../../shared/outlookWindowRecord";
import { expirySummary } from "../../shared/outlook";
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
  assert.equal(gradeLevel({ value: 7352, side: "above" }, "2026-12-14", week.slice(0, 4)), null, "not graded until the week's last session has settled");
  assert.deepEqual(gradeLevel({ value: 7352, side: "above" }, "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-16" }, "Monday's 7,400 high is the save day's and does not count");
  assert.deepEqual(gradeLevel({ value: 7250, side: "below" }, "2026-12-14", week), { outcome: "reached", reachedDay: "2026-12-17" });
  assert.deepEqual(gradeLevel({ value: 7500, side: "above" }, "2026-12-14", week), { outcome: "not reached", reachedDay: null });
  assert.deepEqual(gradeLevel({ value: 7340, side: "at" }, "2026-12-14", week), { outcome: "not graded", reachedDay: null }, "already at the price when saved");
  assert.deepEqual(gradeLevel({ value: 7352, side: "above" }, "2026-12-18", week), { outcome: "not graded", reachedDay: null });
  // A level the index gapped over between two sessions was passed through: reached on the day of the gap.
  const gap = [bar("2026-12-14", 7290, 7320, 7300), bar("2026-12-15", 7380, 7420, 7400), bar("2026-12-16", 7390, 7410, 7400), bar("2026-12-17", 7390, 7410, 7400), bar("2026-12-18", 7150, 7200, 7180)];
  assert.deepEqual(gradeLevel({ value: 7350, side: "above" }, "2026-12-14", gap), { outcome: "reached", reachedDay: "2026-12-15" }, "gapped up over 7,350 from Monday's 7,300 close");
  assert.deepEqual(gradeLevel({ value: 7250, side: "below" }, "2026-12-14", gap), { outcome: "reached", reachedDay: "2026-12-18" }, "gapped down over 7,250 on Friday");
  assert.deepEqual(gradeLevel({ value: 7450, side: "above" }, "2026-12-14", gap), { outcome: "not reached", reachedDay: null });
  assert.match(RECORD_RULE, /a level gapped over between two sessions counts as reached that day/);
  assert.match(RECORD_RULE, /waits for the option map until 10:30 AM ET/);
});

const WEEK: WeekRecord = {
  save: { week: "2026-12-14", day: "2026-12-14", savedMs: et("2026-12-14", 9, 36), spot: 7330 },
  windows: [
    { week: "2026-12-14", from: "2026-12-14", to: "2026-12-20", expiry: "2026-12-18", lo: 7215, hi: 7445, grade: { close: 7301, high: 7392, highDay: "2026-12-15", low: 7240, lowDay: "2026-12-16" } },
    { week: "2026-12-14", from: "2027-01-01", to: "2027-01-31", expiry: "2027-01-15", lo: 7000, hi: 7660, grade: null },
  ],
  levels: [
    { week: "2026-12-14", name: "prior-day high", set: "past bars", value: 7352, side: "above", grade: { outcome: "reached", reachedDay: "2026-12-16" } },
    { week: "2026-12-14", name: "ceiling above", set: "option map", value: 7500, side: "above", grade: { outcome: "not reached", reachedDay: null } },
    { week: "2026-12-14", name: "pin level", set: "option map", value: 7330, side: "at", grade: { outcome: "not graded", reachedDay: null } },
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
  assert.equal(line, "Week of Dec 14, 2026 (saved Mon, Dec 14, 2026, SPX 7,330): range to Dec 18, 2026 7,215 to 7,445: close 7,301, inside, 86 points from the nearer edge; high 7,392 on Tue, Dec 15, 2026, low 7,240 on Wed, Dec 16, 2026. range to Jan 15, 2027 7,000 to 7,660: not graded yet. Reached: prior-day high 7,352 on Wed, Dec 16, 2026. Not reached: ceiling above 7,500. 1 level not graded (at the price when saved, or no session left in the week).");
  const open: WeekRecord = { ...WEEK, save: { ...WEEK.save, week: "2026-12-21", day: "2026-12-21" }, windows: [{ ...WEEK.windows[0], grade: { close: 7460, high: 7470, highDay: "2026-12-23", low: 7300, lowDay: "2026-12-22" } }], levels: [{ ...WEEK.levels[0], grade: null }] };
  const v = outlookRecordView([WEEK, open]);
  assert.equal(v.header, "2 weeks saved (n=2). Ranges: the close landed inside 1 of 2 graded (n=2). Levels: 1 of 2 graded were reached (n=2).");
  assert.match(v.lines[0], /^Week of Dec 21, 2026/, "newest first");
  assert.match(v.lines[0], /outside by 15 points/);
  assert.match(v.lines[0], /1 level not graded yet\./);
  assert.doesNotMatch([v.header, ...v.lines, v.rule, RECORD_RULE].join(" "), /%/, "counts, never a rate");
  assert.doesNotMatch([v.header, ...v.lines, v.rule, off.header].join(" "), BANNED);
  assert.match(outlookRecordView([{ ...WEEK, windows: [{ ...WEEK.windows[1] }], levels: [] }]).header, /Ranges: none graded yet \(n=0\)\. Levels: none graded yet \(n=0\)\./);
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
