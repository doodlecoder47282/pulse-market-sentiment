// Every hard-coded date list in the terminal: it must not run out quietly, and the year change must read right.
//
// The first test reads the real clock ON PURPOSE. When it fails, a list has under 60 days left: read the page named in
// the message, add the published dates in shared/releaseDates.ts (or shared/exchangeCalendar.ts) and set the read date.
// Do not move the limit, and do not work a date out by a pattern.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { addDays, CALENDAR_FIRST_YEAR, CALENDAR_LAST_YEAR, etDate, etWallToEpochMs, isTradingDay } from "../../shared/exchangeCalendar";
import { BEA_MONTHLY, CPI_RELEASES, FED_DECISIONS, FED_MEETINGS, JOBS_REPORT, lastDate, listsEndedBefore, PPI_RELEASES, RELEASE_LISTS } from "../../shared/releaseDates";
import { MACRO_CALENDAR_VALID_THROUGH, MACRO_COVERAGE, MACRO_EVENTS, minutesToNextTier1 } from "../../shared/macroCalendar";
import { EQUITY_COVERAGE_FROM, EQUITY_COVERAGE_THROUGH } from "../../shared/equityCalendar";
import { equityDay, previousSessions, referenceSessions, scheduledSession } from "../../server/equityCalendar";
import { monthlyExpirationDay, vixExpirationDay } from "../../shared/opexDay";
import { monthlyTarget } from "../../shared/monthlyRoll";
import { buildVolCalendar } from "../../server/volCalendar";
import { buildEconWeek, nasdaqChips, publishedMacro } from "../../server/econWeek";
import { macroCatalysts } from "../../server/tickerCalendar";
import { nasdaqEconEvents } from "../../server/news";
import { importanceOfEventName } from "../../server/sources/parse";
import { weekStart } from "../../client/src/lib/newsWeek";

const MIN_DAYS_LEFT = 60;
const at = (iso: string, hh = 12, mm = 0) => etWallToEpochMs(iso, hh * 60 + mm);
const wall = (d: string, h: number, m: number) => at(d, h, m);
const daysLeft = (end: string, today: string) => Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000);

/** Every list and the last day it speaks for. */
const LISTS = [
  ...RELEASE_LISTS.map((l) => ({ name: l.name, end: lastDate(l), where: `${l.url} (shared/releaseDates.ts)` })),
  { name: "Setup-rule release calendar", end: MACRO_CALENDAR_VALID_THROUGH, where: "shared/macroCalendar.ts" },
  { name: "Exchange holidays and early closes", end: `${CALENDAR_LAST_YEAR}-12-31`, where: "https://www.nyse.com/markets/hours-calendars (shared/exchangeCalendar.ts)" },
  { name: "Trade Brief schedule", end: EQUITY_COVERAGE_THROUGH, where: "shared/equityCalendar.ts" },
];
const shortLists = (today: string) => LISTS.filter((l) => daysLeft(l.end, today) < MIN_DAYS_LEFT);

test("no date list has under 60 days left (real clock)", () => {
  const short = shortLists(etDate(Date.now()));
  assert.deepEqual(short.map((l) => `${l.name} ends ${l.end}: refresh it from ${l.where}`), []);
});

test("the 60-day guard does fire", () => {
  assert.deepEqual(shortLists("2026-12-28"), []);
  assert.ok(shortLists("2027-10-05").some((l) => l.name === JOBS_REPORT.name));
  assert.ok(!shortLists("2027-10-04").length, "exactly 60 days is enough");
});

test("no other source file keeps its own run of future dates", () => {
  const root = path.resolve(import.meta.dirname, "../..");
  // The two shared lists; the rest are written sample or fixture data, not calendars.
  const allowed = new Set(["shared/releaseDates.ts", "shared/exchangeCalendar.ts"]);
  const bad: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== "fixtures" && e.name !== "node_modules") walk(rel); continue; }
      if (!/\.tsx?$/.test(e.name) || allowed.has(rel) || /fixture|sample/i.test(e.name)) continue;
      const code = readFileSync(path.join(root, rel), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
      const dates = new Set([...code.matchAll(/["'](\d{4}-\d{2}-\d{2})["']/g)].map((m) => m[1]).filter((d) => d >= "2026-12-27"));
      if (dates.size >= 3) bad.push(`${rel}: ${[...dates].join(", ")}`);
    }
  };
  for (const d of ["server", "shared", "client/src"]) walk(d);
  assert.deepEqual(bad, [], "put published dates in shared/releaseDates.ts");
});

test("each list names its official page and read date, ascends, and holds weekdays only", () => {
  for (const l of RELEASE_LISTS) {
    assert.match(l.url, /^https:\/\/www\.(federalreserve|bls|bea)\.gov\//, l.name);
    assert.match(l.readOn, /^\d{4}-\d{2}-\d{2}$/, l.name);
    assert.deepEqual([...new Set(l.dates)].sort(), [...l.dates], l.name);
    for (const d of l.dates) assert.ok(![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()), `${l.name} ${d}`);
  }
  // Twelve 2027 releases of each monthly report; seven Fed decisions (the October meeting has none).
  for (const l of [JOBS_REPORT, CPI_RELEASES, PPI_RELEASES, BEA_MONTHLY]) assert.equal(l.dates.filter((d) => d.startsWith("2027")).length, 12, l.name);
  assert.deepEqual(FED_DECISIONS.dates.filter((d) => d.startsWith("2027")), ["2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-11-17"]);
  assert.match(MACRO_COVERAGE.FOMC, /tentative until the meeting before it/);
  for (const m of FED_MEETINGS) assert.equal(addDays(m.start, 1), m.end);
});

test("setup rules: the release calendar is known across the year change, and unknown past its end", () => {
  const next = (iso: string, hh = 12) => { const r = minutesToNextTier1(at(iso, hh), wall); return [r.known, r.next?.name, r.next?.date]; };
  assert.deepEqual(next("2026-12-31"), [true, "NFP", "2027-01-08"]);
  assert.deepEqual(next("2027-01-01"), [true, "NFP", "2027-01-08"]);
  assert.deepEqual(next("2027-01-04"), [true, "NFP", "2027-01-08"]);
  assert.equal(minutesToNextTier1(at("2027-01-08", 8), wall).minutes, 30);
  assert.deepEqual(next("2027-01-08"), [true, "CPI", "2027-01-13"]);
  assert.equal(minutesToNextTier1(at("2027-01-27", 13), wall).minutes, 60);
  assert.deepEqual(next("2027-01-27", 13), [true, "FOMC", "2027-01-27"]);
  assert.deepEqual(next("2027-01-27", 15), [true, "PCE", "2027-01-28"]);
  assert.equal(minutesToNextTier1(at("2028-01-03"), wall).known, false);
  assert.deepEqual(MACRO_EVENTS.map((e) => e.date), MACRO_EVENTS.map((e) => e.date).sort());
});

test("Trade Brief: the exchange schedule covers the year change from the one shared table", () => {
  assert.equal(EQUITY_COVERAGE_FROM, `${CALENDAR_FIRST_YEAR}-01-01`);
  assert.equal(EQUITY_COVERAGE_THROUGH, `${CALENDAR_LAST_YEAR}-12-31`);
  assert.deepEqual(["2026-12-31", "2027-01-01", "2027-01-04", "2027-01-08", "2027-01-27"].map((d) => equityDay(d).kind), ["regular", "holiday", "regular", "regular", "regular"]);
  assert.equal(equityDay("2027-11-26").kind, "early_close");
  assert.equal(equityDay("2029-01-02").kind, "unknown");
  assert.deepEqual(previousSessions("2027-01-04", 2), ["2026-12-30", "2026-12-31"]);
  assert.deepEqual(referenceSessions("2027-01-04", "swing"), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);
  assert.equal(scheduledSession(at("2027-01-04")).schedule.coverage, "covered");
  assert.match(scheduledSession(at("2029-01-02")).label, /^Schedule not known outside the published 2026 to 2028 calendar/);
});

/** buildEconWeek with every network read failing, at a fixed time. */
async function offlineWeek(nowMs: number, monday?: string) {
  const realFetch = globalThis.fetch, realNow = Date.now;
  globalThis.fetch = (async () => { throw new Error("no network in this test"); }) as typeof fetch;
  Date.now = () => nowMs;
  try { return await buildEconWeek(monday); } finally { globalThis.fetch = realFetch; Date.now = realNow; }
}
const on = (w: Awaited<ReturnType<typeof buildEconWeek>>, iso: string) => w.days.find((d) => d.iso === iso)!.events;

test("week calendar with no live source: published dates, nothing on New Year's Day, the January 27 decision there", async () => {
  const w0 = await offlineWeek(at("2026-12-31"));
  assert.equal(w0.weekOfMon, "2026-12-28");
  assert.deepEqual(on(w0, "2027-01-01"), [], "January 1 is a holiday: no jobs report, no ISM");
  assert.ok(!w0.days.flatMap((d) => d.events).some((e) => e.family === "NFP"));

  const w1 = await offlineWeek(at("2027-01-04"));
  assert.equal(w1.weekOfMon, "2027-01-04");
  assert.ok(on(w1, "2027-01-04").some((e) => e.title === "ISM Mfg 10am" && e.estimated), "first trading day of January, marked an estimate");
  const jobs = on(w1, "2027-01-08").find((e) => e.family === "NFP")!;
  assert.equal(jobs.when, at("2027-01-08", 8, 30) / 1000);
  assert.ok(!jobs.estimated);
  assert.match(jobs.source!, /^BLS schedule \(copy read 2026-12-27\)$/);

  const w4 = await offlineWeek(at("2027-01-27"));
  const fed = on(w4, "2027-01-27").find((e) => e.kind === "FOMC")!;
  assert.equal(fed.when, at("2027-01-27", 14) / 1000);
  assert.deepEqual(on(w4, "2027-01-28").filter((e) => e.family).map((e) => e.family).sort(), ["GDP", "PCE"]);

  // The October 2027 meeting is shown with no decision; past the lists the calendar says the dates are not known.
  const oct = await offlineWeek(at("2027-10-25"));
  assert.ok(on(oct, "2027-10-27").some((e) => e.longTitle.startsWith("FOMC strategy meeting (no rate decision)")));
  assert.ok(!oct.days.flatMap((d) => d.events).some((e) => e.title === "FOMC 2pm"));
  const late = await offlineWeek(at("2028-02-07"), "2028-02-07");
  assert.match(late.sources!.find((x) => /^Published dates for/.test(x.name))!.note!, /Jobs report \(Employment Situation\): not known after 2027-12-03/);
  assert.ok(!late.days.flatMap((d) => d.events).some((e) => e.family));
});

test("the week starts from New York's date: Saturday evening is not yet Sunday", async () => {
  // January 9, 2027, 8 PM ET is Sunday in UTC.
  assert.equal((await offlineWeek(at("2027-01-09", 20))).weekOfMon, "2027-01-04");
  assert.equal((await offlineWeek(at("2027-01-10", 12))).weekOfMon, "2027-01-11");
  // The News tab's buckets: December 31 at 8 PM ET is January 1 in UTC, same week; Sunday January 3 at 9 PM is not Monday's.
  const key = (iso: string, h: number) => new Date(weekStart(at(iso, h) / 1000) * 1000).toISOString().slice(0, 10);
  assert.equal(key("2026-12-31", 20), "2026-12-28");
  assert.equal(key("2027-01-03", 21), "2026-12-28");
  assert.equal(key("2027-01-04", 8), "2027-01-04");
});

test("publishedMacro never places a jobs report by the first-Friday rule", () => {
  assert.deepEqual(publishedMacro(["2027-01-01", "2027-10-01"]), []);
  assert.deepEqual(publishedMacro(["2027-01-08", "2027-10-08"]).map((c) => c.family), ["NFP", "NFP"]);
});

test("expiries move for a holiday, on Cboe's own two examples", () => {
  assert.equal(vixExpirationDay("2026-05-01"), "2026-05-19"); // Cboe notice 59779
  assert.equal(vixExpirationDay("2027-05-01"), "2027-05-18"); // Cboe's August 2026 futures expirations file
  assert.equal(vixExpirationDay("2026-12-01"), "2026-12-16");
  assert.equal(vixExpirationDay("2027-08-01"), "2027-08-18");
  assert.equal(monthlyExpirationDay("2027-06-01"), "2027-06-17");
  assert.equal(monthlyTarget("2027-06-01").iso, "2027-06-17");
  assert.equal(monthlyTarget("2027-01-04").iso, "2027-01-15");
  const cal = buildVolCalendar(at("2027-04-20")).events;
  assert.equal(cal.find((e) => e.type === "quad_witching")!.date, "2027-06-17");
  assert.ok(cal.some((e) => e.type === "vix_exp" && e.date === "2027-05-18"));
  for (let m = 1; m <= 12; m++) assert.ok(isTradingDay(vixExpirationDay(`2027-${String(m).padStart(2, "0")}-01`)));
});

test("ticker calendar: the next market dates come from the shared lists, and an ended list is named", () => {
  assert.deepEqual(macroCatalysts(at("2027-01-04")).macro.map((m) => [m.date, m.category, m.daysOut]), [["2027-01-08", "macro", 4], ["2027-01-13", "macro", 9], ["2027-01-15", "opex", 11]]);
  assert.deepEqual(macroCatalysts(at("2027-01-04")).warnings, []);
  assert.ok(macroCatalysts(at("2027-12-20")).warnings.some((w) => /Jobs report.*after 2027-12-03 are not known/.test(w)));
  assert.equal(listsEndedBefore("2027-01-27").length, 0);
});

test("V28: a Nasdaq release is ranked by its type, whatever number (or none) Nasdaq sends", () => {
  const row = (eventName: string, impact = 0) => ({ date: "2027-01-13", time: "08:30", eventName, country: "United States", impact });
  const want: Array<[string, string]> = [
    ["CPI (MoM)", "HIGH"], ["Core CPI (YoY)", "HIGH"], ["Nonfarm Payrolls", "HIGH"], ["Unemployment Rate", "HIGH"], ["GDP (QoQ)", "HIGH"],
    ["Core PCE Price Index (MoM)", "HIGH"], ["Fed Interest Rate Decision", "HIGH"], ["FOMC Meeting Minutes", "MED"], ["PPI (MoM)", "MED"],
    ["ADP Nonfarm Employment Change", "MED"], ["ISM Manufacturing PMI", "MED"], ["Initial Jobless Claims", "MED"], ["Retail Sales (MoM)", "MED"],
    ["Michigan Consumer Sentiment", "MED"], ["Nonfarm Productivity (QoQ)", "LOW"], ["Cleveland CPI (MoM)", "LOW"], ["Dallas Fed PCE", "LOW"],
    ["Atlanta Fed GDPNow", "LOW"], ["St. Louis Fed CPI", "LOW"], ["New York Fed PCE Nowcast", "LOW"],
    ["NY Fed 1-Year Consumer Inflation Expectations", "LOW"], ["3-Month Bill Auction", "LOW"],
  ];
  for (const [name, imp] of want) {
    assert.equal(importanceOfEventName(name), imp, name);
    for (const impact of [0, 1, 3, NaN]) {
      assert.equal(nasdaqEconEvents([row(name, impact)])[0].importance, imp, `${name} in News`);
      assert.equal(nasdaqChips([row(name, impact)])[0].importance, imp, `${name} on the week band`);
    }
  }
  for (const n of ["Dallas Fed PCE", "Cleveland CPI (MoM)"]) assert.equal(nasdaqChips([row(n)])[0].family, null, `${n} is not merged into the national release`);
  assert.match(nasdaqChips([row("CPI (MoM)")])[0].note!, /set by Batcave/);
  assert.match(readFileSync(path.resolve(import.meta.dirname, "../../client/src/components/NewsPanel.tsx"), "utf8"), /Batcave&apos;s own ranking, by release type/);
});
