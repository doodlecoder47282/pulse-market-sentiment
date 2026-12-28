// Today's releases and earnings under the Signals Today card. Fixtures are built by the server's own chip
// builders, so the labels are the ones the route really sends ("10:00am et", not "10:00 AM ET").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { todayCalendar, clockOf, EARNINGS_LIST_TICKERS, EARNINGS_LIST_COMPANIES, type CalendarEvent, type CalendarWeek } from "../../shared/todayCalendar";
import { nasdaqChips } from "../../server/econWeek";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const DAY = "2026-12-01";
const nq = (time: string, eventName: string, impact = 2) => nasdaqChips([{ date: DAY, time, eventName, country: "United States", impact }]) as unknown as CalendarEvent[];
const earn = (ticker: string, tag: "AC" | "BMO" | "TBD"): CalendarEvent => ({ kind: "EARN", title: `${ticker} ${tag}`, longTitle: `${ticker} Earnings · x · Nasdaq (unofficial)`, importance: "MED", when: etWallToEpochMs(DAY, tag === "AC" ? 990 : 420) / 1000, timeLabel: tag, ticker, note: tag });
const OK = [{ name: "BLS", state: "ok" as const }, { name: "Nasdaq (unofficial API)", state: "ok" as const }, { name: "Nasdaq earnings (unofficial API)", state: "ok" as const }];
const week = (events: CalendarEvent[], sources: CalendarWeek["sources"] = OK): CalendarWeek => ({ days: [{ iso: "2026-11-30", events: [] }, { iso: DAY, events }], sources });
const NINE = etWallToEpochMs(DAY, 9 * 60);
const ELEVEN = etWallToEpochMs(DAY, 11 * 60);

test("the calendar's own time label is read: '10:00am et' is 10:00 AM; 'all day', 'time TBA' and earnings tags have no clock", () => {
  const [chip] = nq("10:00", "ISM Manufacturing PMI");
  assert.match(chip.timeLabel, /^10:00am et$/i, `the server writes ${chip.timeLabel}`);
  assert.equal(clockOf(chip), "10:00 AM");
  assert.equal(clockOf({ timeLabel: "8:30am et" }), "8:30 AM");
  assert.equal(clockOf({ timeLabel: "2:00pm et" }), "2:00 PM");
  for (const none of ["all day", "time TBA", "AC", "BMO", "TBD", ""]) assert.equal(clockOf({ timeLabel: none }), "", none);
});

test("releases in time order with their clock times; earnings by before the open and after the close", () => {
  const c = todayCalendar(week([
    ...nq("10:00", "ISM Manufacturing PMI", 3), ...nq("09:45", "S&P Global Manufacturing PMI"), ...nq("10:00", "JOLTS Job Openings", 3),
    earn("NVDA", "AC"), earn("COST", "BMO"), earn("AVGO", "AC"),
  ]), DAY, NINE);
  assert.equal(c.state, "ok");
  assert.equal(c.releases, "Scheduled today (ET): 9:45 AM S&P Global Manufacturing PMI; 10:00 AM ISM Manufacturing PMI; 10:00 AM JOLTS Job Openings.");
  assert.equal(c.earnings, "Earnings today among the 18 large companies the desk tracks (the Mag 7 and 11 others): before the open COST; after the close AVGO, NVDA. Other companies are not listed here.");
  assert.equal(c.missing, null);
});

test("a release whose time has passed is marked already out; one with no clock time never is; an estimate says so", () => {
  const est = { ...nq("08:30", "Core PCE Price Index")[0], estimated: true };
  const c = todayCalendar(week([...nq("10:00", "ISM Manufacturing PMI"), ...nq("14:00", "Fed speech"), est, ...nq("All Day", "Auto sales")]), DAY, ELEVEN);
  assert.match(c.releases!, /8:30 AM Core PCE Price Index \(date is an estimate\), already out/);
  assert.match(c.releases!, /10:00 AM ISM Manufacturing PMI, already out/);
  assert.match(c.releases!, /2:00 PM Fed speech(;|\.)/);
  assert.doesNotMatch(c.releases!, /Auto sales, already out/);
});

test("more than five releases: the most important are kept, in time order, and the rest are counted", () => {
  const many = [1, 2, 3, 4, 5, 6, 7].flatMap((i) => nq(`10:0${i}`, `Release ${i}`).map((e) => ({ ...e, importance: i === 7 ? ("HIGH" as const) : i > 4 ? ("LOW" as const) : ("MED" as const) })));
  const c = todayCalendar(week(many), DAY, NINE);
  assert.equal(c.releases, "Scheduled today (ET): 10:01 AM Release 1; 10:02 AM Release 2; 10:03 AM Release 3; 10:04 AM Release 4; 10:07 AM Release 7; and 2 more on the Models tab.");
});

test("no earnings from the list on a day the earnings source was read: said, and said to be that list only", () => {
  const c = todayCalendar(week(nq("10:00", "ISM Manufacturing PMI")), DAY, NINE);
  assert.equal(c.earnings, "None of the 18 large companies the desk tracks (the Mag 7 and 11 others) report today. Other companies are not listed here.");
  const unread = todayCalendar(week(nq("10:00", "ISM Manufacturing PMI"), [{ name: "Nasdaq earnings (unofficial API)", state: "failed" }]), DAY, NINE);
  assert.equal(unread.earnings, null, "not read: no claim that none report");
  assert.match(unread.missing!, /^Not read: Nasdaq earnings \(unofficial API\)\./);
});

test("the list size in the words is the server's list size", () => {
  const src = read("server/econWeek.ts");
  const block = /EARNINGS_WATCHLIST = new Set\(\[([\s\S]*?)\]\)/.exec(src)![1];
  const tickers = block.match(/"[A-Z]+"/g) ?? [];
  assert.equal(tickers.length, EARNINGS_LIST_TICKERS);
  // Alphabet is listed under both of its tickers: one company.
  assert.ok(tickers.includes('"GOOGL"') && tickers.includes('"GOOG"'));
  assert.equal(tickers.length - 1, EARNINGS_LIST_COMPANIES);
});

test("a source that was not read is named: a missing release must not look like a quiet day", () => {
  const c = todayCalendar(week([], [{ name: "BLS", state: "ok" }, { name: "Nasdaq (unofficial API)", state: "failed" }, { name: "BEA", state: "partial" }]), DAY, NINE);
  assert.equal(c.state, "none_today");
  assert.equal(c.releases, "No release scheduled today on the desk's calendar.");
  assert.equal(c.missing, "Not read: Nasdaq (unofficial API), BEA (in part). A release from there would be missing from this line.");
});

test("loading says nothing; a failed read and a weekend are said as such", () => {
  assert.deepEqual(todayCalendar(null, DAY, NINE, { loading: true }), { state: "loading", releases: null, earnings: null, missing: null, timesNote: null, timesDetail: null, chip: null });
  assert.equal(todayCalendar(null, DAY, NINE, { failed: true }).releases, "Today's calendar: not read just now.");
  assert.equal(todayCalendar(null, DAY, NINE).state, "unavailable");
  const wk = todayCalendar(week([]), "2026-12-05", NINE);
  assert.equal(wk.state, "no_day");
  assert.match(wk.releases!, /^No calendar for today/);
});

test("earnings with no time given are said so; no line says what a release will do", () => {
  const c = todayCalendar(week([earn("JPM", "TBD"), ...nq("10:00", "ISM Manufacturing PMI")]), DAY, NINE);
  assert.match(c.earnings!, /: time not given JPM\. Other companies/);
  assert.doesNotMatch(`${c.releases} ${c.earnings}`, /expect|watch for|should|risk|bull|bear|move the/i);
});

test("the lines are under the VIX line on Signals and read the calendar the Models tab already uses", () => {
  const d = read("client/src/components/TodayCalendarLines.tsx");
  assert.match(d, /queryKey: \["\/api\/econ-week", "today"\]/);
  assert.match(d, /data-testid="today-calendar"/);
  assert.match(d, /enabled: active/);
  const p = read("client/src/pages/dashboard.tsx");
  assert.ok(p.indexOf("today-vix-line") < p.indexOf("<TodayCalendarLines"));
});

// What the live line showed at 12:57 PM ET on 2026-12-01: "Chicago PMI; Dallas Fed Mfg Business Index; 3-Month
// Bill Auction; 6-Month Bill Auction; 10:00 AM ISM Manufacturing PMI (date is an estimate), already out; and 17 more."
test("with a timed release on the day only timed ones are named; untimed are counted; a duplicate estimate is dropped", async () => {
  const { nasdaqTimeNote } = await import("../../server/econWeek");
  const untimed = ["Chicago PMI", "Dallas Fed Mfg Business Index", "3-Month Bill Auction", "6-Month Bill Auction", "ISM Manufacturing PMI", "Construction Spending"].flatMap((n) => nq("", n));
  const est = { ...nq("10:00", "ISM Manufacturing PMI")[0], estimated: true, longTitle: "ISM Manufacturing PMI · 10:00am et · ESTIMATE (cadence rule)" };
  const timedReal = nq("09:45", "S&P Global Manufacturing PMI");
  const note = nasdaqTimeNote([...untimed, ...timedReal] as any, ["gmt", "country", "eventName", 'time sample: none']);
  assert.equal(note, '1 of 7 US rows this week came with a clock time (fields sent: gmt, country, eventName, time sample: none)');
  assert.equal(nasdaqTimeNote(timedReal as any, []), undefined, "most rows timed: nothing to say");
  const c = todayCalendar(week([...untimed, est, ...timedReal], [...OK.slice(0, 1), { name: "Nasdaq (unofficial API)", state: "ok", note }, OK[2]]), DAY, ELEVEN);
  assert.equal(c.releases, "Scheduled today (ET): 9:45 AM S&P Global Manufacturing PMI, already out; and 6 more on the Models tab.");
  assert.equal(c.timesNote, "6 of today's 7 releases came with no clock time from the calendar, and are counted, not named.");
  assert.equal(c.timesDetail, note, "the field names stay in a tooltip, off the card's text");
  assert.doesNotMatch(c.timesNote!, /fields sent/);
});

test("with no timed release at all, known releases are named before auctions and the like", () => {
  const rows = [...nq("", "3-Month Bill Auction"), ...nq("", "6-Month Bill Auction"), { ...nq("", "ISM Manufacturing PMI")[0], family: "ISM" }, { ...nq("", "JOLTS Job Openings")[0], family: "JOLTS" }];
  const c = todayCalendar(week(rows), DAY, NINE);
  assert.match(c.releases!, /^Scheduled today \(ET\): ISM Manufacturing PMI; JOLTS Job Openings; 3-Month Bill Auction; 6-Month Bill Auction\.$/);
  assert.equal(c.timesNote, "4 of today's 4 releases came with no clock time from the calendar.");
});

test("an estimate is dropped by release family even when the names differ, never by an empty name; kept and labelled otherwise", () => {
  const est = (name: string, family: string | null) => ({ ...nq("08:30", name)[0], estimated: true, family });
  const byFamily = todayCalendar(week([est("Consumer Price Index", "CPI"), { ...nq("08:30", "CPI")[0], family: "CPI" }]), DAY, NINE);
  assert.doesNotMatch(byFamily.releases!, /estimate/);
  const blank = todayCalendar(week([est("Core PCE Price Index", "PCE"), ...nq("10:00", "&nbsp;"), ...nq("10:00", "---")]), DAY, NINE);
  assert.match(blank.releases!, /8:30 AM Core PCE Price Index \(date is an estimate\)/, "a real row with no usable name drops nothing");
  const kept = todayCalendar(week([est("Core PCE Price Index", "PCE"), ...nq("10:00", "ISM Manufacturing PMI")]), DAY, NINE);
  assert.match(kept.releases!, /8:30 AM Core PCE Price Index \(date is an estimate\)/);
  assert.equal(kept.timesNote, null);
});
