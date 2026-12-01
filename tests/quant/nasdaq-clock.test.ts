// Nasdaq's calendar sends times under "gmt"; whether they are Eastern or GMT is decided from known releases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clockMinutes, etOffsetMinutes, nasdaqClockBasis, nasdaqEtTime } from "../../server/sources/nasdaqClock";

const row = (date: string, raw: string, eventName: string, country = "United States") => ({ date, raw, eventName, country });

test("a clock time is read from the forms a calendar writes; '24H', 'All Day' and an empty cell are no clock time", () => {
  assert.equal(clockMinutes("10:00"), 600);
  assert.equal(clockMinutes("9:45"), 585);
  assert.equal(clockMinutes("03:00 PM"), 900);
  assert.equal(clockMinutes("12:15 am"), 15);
  assert.equal(clockMinutes("13:30:00"), 810);
  assert.equal(clockMinutes("2026-12-01T13:30:00Z"), 810);
  assert.equal(clockMinutes("2026-12-01 08:30:00.000-05:00"), 510);
  for (const none of ["24H", "All Day", "Tentative", "", "&nbsp;", "25:00", "10:75", null, undefined]) assert.equal(clockMinutes(none as any), null, String(none));
});

test("New York is 5 hours behind UTC in December and 4 in July", () => {
  assert.equal(etOffsetMinutes("2026-12-01"), 300);
  assert.equal(etOffsetMinutes("2026-07-01"), 240);
});

test("known releases at their Eastern times: the field is Eastern, and times pass through", () => {
  const rows = [row("2026-12-01", "10:00", "ISM Manufacturing PMI"), row("2026-12-03", "08:30", "Initial Jobless Claims"), row("2026-12-01", "09:45", "S&P Global Manufacturing PMI Final")];
  const c = nasdaqClockBasis(rows);
  assert.equal(c.basis, "et");
  assert.equal(c.note, "times read as Eastern: 2 of 2 known releases sit at their Eastern time");
  assert.equal(nasdaqEtTime("09:45", "2026-12-01", c.basis), "09:45");
});

test("known releases five hours ahead in December: the field is GMT, and times are converted", () => {
  const rows = [row("2026-12-01", "15:00", "ISM Manufacturing PMI"), row("2026-12-03", "13:30", "Initial Jobless Claims"), row("2026-12-04", "13:30", "Nonfarm Payrolls")];
  const c = nasdaqClockBasis(rows);
  assert.equal(c.basis, "gmt");
  assert.match(c.note, /^times read as GMT and converted: 3 of 3/);
  assert.equal(nasdaqEtTime("14:45", "2026-12-01", c.basis), "09:45");
  assert.equal(nasdaqEtTime("14:00", "2026-07-01", c.basis), "10:00", "four hours in summer");
  assert.equal(nasdaqEtTime("03:00", "2026-12-01", c.basis), "", "the evening before in New York: not printed");
});

test("no known release, or known releases that disagree: unknown, and no time is printed", () => {
  const none = nasdaqClockBasis([row("2026-12-01", "15:00", "3-Month Bill Auction"), row("2026-12-01", "10:00", "ISM Manufacturing PMI", "Germany")]);
  assert.equal(none.basis, "unknown");
  assert.match(none.note, /^no release with a known time was found/);
  assert.equal(nasdaqEtTime("15:00", "2026-12-01", none.basis), "");
  const split = nasdaqClockBasis([row("2026-12-01", "10:00", "ISM Manufacturing PMI"), row("2026-12-03", "13:30", "Initial Jobless Claims")]);
  assert.equal(split.basis, "unknown");
  assert.match(split.note, /known releases disagree \(1 at Eastern, 1 at GMT, 0 at neither\)/);
  const off = nasdaqClockBasis([row("2026-12-01", "11:00", "ISM Manufacturing PMI"), row("2026-12-03", "09:00", "Initial Jobless Claims"), row("2026-12-04", "08:30", "Nonfarm Payrolls")]);
  assert.equal(off.basis, "unknown", "more known releases off than on: not trusted");
});

test("the reader takes the time from 'time' or 'gmt', decides the basis from the rows, and hands on Eastern HH:MM", () => {
  const f = readFileSync(new URL("../../server/sources/official.ts", import.meta.url), "utf8");
  assert.match(f, /raw: String\(row\.time \?\? row\.gmt \?\? ""\),/);
  assert.match(f, /const clock = nasdaqClockBasis\(raws\);/);
  assert.match(f, /time: nasdaqEtTime\(raw, r\.date, clock\.basis\)/);
  assert.match(f, /fieldNames\.push\(clock\.note\);/, "how the basis was decided is kept with the source note");
});

test("the morning sheet's label is not title-cased word by word", () => {
  const c = readFileSync(new URL("../../client/src/components/TodayCard.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(c, /font-semibold capitalize/);
  assert.match(c, /r\.name\.charAt\(0\)\.toUpperCase\(\) \+ r\.name\.slice\(1\)/);
});

test("only exact US rows are US: a country that merely contains 'us', or no country at all, is not", async () => {
  const { isUs } = await import("../../server/sources/nasdaqClock");
  for (const yes of ["US", "usa", "United States", " United States "]) assert.equal(isUs(yes), true, yes);
  for (const no of ["Australia", "Russia", "Belarus", "Cyprus", "Austria", "", null, undefined]) assert.equal(isUs(no as any), false, String(no));
  const { nasdaqChips } = await import("../../server/econWeek");
  const chips = nasdaqChips([
    { date: "2026-12-01", time: "10:00", eventName: "ISM Manufacturing PMI", country: "United States", impact: 0 },
    { date: "2026-12-01", time: "19:30", eventName: "Unemployment Rate", country: "Australia", impact: 0 },
    { date: "2026-12-01", time: "08:00", eventName: "Retail Sales", country: "Russia", impact: 0 },
    // Seen live 2026-12-01: Australian releases with an empty country cell came through as US.
    { date: "2026-11-30", time: "19:00", eventName: "MI Inflation Gauge", country: "", impact: 0 },
  ]);
  assert.deepEqual(chips.map((c) => c.longTitle.split(" · ")[0]), ["ISM Manufacturing PMI"]);
});

test("an event belongs to its New York calendar day: 7:30 PM ET on Monday is Monday, not Tuesday", async () => {
  const { etDayOf } = await import("../../server/econWeek");
  const { etWallToEpochMs } = await import("../../shared/exchangeCalendar");
  assert.equal(etDayOf(etWallToEpochMs("2026-11-30", 19 * 60 + 30) / 1000), "2026-11-30");
  assert.equal(etDayOf(etWallToEpochMs("2026-12-01", 10 * 60) / 1000), "2026-12-01");
  assert.equal(etDayOf(etWallToEpochMs("2026-07-01", 20 * 60 + 30) / 1000), "2026-07-01", "summer too");
  const f = readFileSync(new URL("../../server/econWeek.ts", import.meta.url), "utf8");
  assert.match(f, /const key = etDayOf\(ev\.when\);/);
  assert.match(f, /\$\{ev\.kind\}\|\$\{etDayOf\(ev\.when\)\}\|/, "the duplicate check uses the same day as the buckets");
  assert.match(f, /if \(!isUs\(row\.country\)\) continue;/);
});

