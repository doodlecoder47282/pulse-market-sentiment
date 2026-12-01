// Today's releases and earnings under the Signals Today card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { todayCalendar, type CalendarEvent, type CalendarWeek } from "../../shared/todayCalendar";
import { etWallToEpochMs } from "../../shared/exchangeCalendar";

const at = (hh: number, mm: number) => etWallToEpochMs("2026-12-01", hh * 60 + mm) / 1000;
const ev = (o: Partial<CalendarEvent>): CalendarEvent => ({ kind: "ECON", title: "x", longTitle: "x", importance: "MED", when: at(10, 0), timeLabel: "10:00 AM ET", ...o });
const week = (events: CalendarEvent[], sources?: CalendarWeek["sources"]): CalendarWeek => ({ days: [{ iso: "2026-11-30", events: [] }, { iso: "2026-12-01", events }], sources });
const NINE = etWallToEpochMs("2026-12-01", 9 * 60);

test("releases in time order with their clock times; earnings by before the open and after the close", () => {
  const c = todayCalendar(week([
    ev({ longTitle: "ISM Manufacturing PMI · 10:00 AM ET · Nasdaq (unofficial)", importance: "HIGH" }),
    ev({ longTitle: "S&P Global Manufacturing PMI · 9:45 AM ET · Nasdaq (unofficial)", when: at(9, 45), timeLabel: "9:45 AM ET" }),
    ev({ longTitle: "JOLTS Job Openings · 10:00 AM ET · BLS (official)", importance: "HIGH" }),
    ev({ kind: "EARN", title: "MRVL AC", longTitle: "MRVL Earnings · After Close · Nasdaq (unofficial)", ticker: "MRVL", note: "AC", timeLabel: "AC", when: at(16, 30) }),
    ev({ kind: "EARN", title: "CPRT BMO", ticker: "CPRT", note: "BMO", timeLabel: "BMO", when: at(7, 0) }),
    ev({ kind: "EARN", title: "OKTA AC", ticker: "OKTA", note: "AC", timeLabel: "AC", when: at(16, 30) }),
  ]), "2026-12-01", NINE);
  assert.equal(c.state, "ok");
  assert.equal(c.releases, "Scheduled today (ET): 9:45 AM S&P Global Manufacturing PMI; 10:00 AM ISM Manufacturing PMI; 10:00 AM JOLTS Job Openings.");
  assert.equal(c.earnings, "Earnings today, from the desk's watch list only: before the open CPRT; after the close MRVL, OKTA.");
  assert.equal(c.missing, null);
});

test("a release whose time has passed is marked already out; an estimated date is said to be an estimate", () => {
  const c = todayCalendar(week([
    ev({ longTitle: "Jobless Claims · 8:30 AM ET", when: at(8, 30), timeLabel: "8:30 AM ET" }),
    ev({ longTitle: "Core PCE Price Index · 8:30 AM ET · ESTIMATE (cadence rule)", when: at(8, 30), timeLabel: "8:30 AM ET", estimated: true }),
    ev({ longTitle: "Fed speaker · All Day", timeLabel: "All Day", when: at(0, 0), importance: "LOW" }),
  ]), "2026-12-01", NINE);
  assert.equal(c.releases, "Scheduled today (ET): Fed speaker; 8:30 AM Jobless Claims, already out; 8:30 AM Core PCE Price Index (date is an estimate), already out.");
});

test("more than five releases: the most important are kept, in time order, and the rest are counted", () => {
  const many = [1, 2, 3, 4, 5, 6, 7].map((i) => ev({ longTitle: `Release ${i} · 10:0${i} AM ET`, when: at(10, i), timeLabel: `10:0${i} AM ET`, importance: i === 7 ? "HIGH" : i > 4 ? "LOW" : "MED" }));
  const c = todayCalendar(week(many), "2026-12-01", NINE);
  assert.equal(c.releases, "Scheduled today (ET): 10:01 AM Release 1; 10:02 AM Release 2; 10:03 AM Release 3; 10:04 AM Release 4; 10:07 AM Release 7; and 2 more.");
});

test("a source that was not read is named: a missing release must not look like a quiet day", () => {
  const c = todayCalendar(week([], [{ name: "BLS", state: "ok" }, { name: "Nasdaq (unofficial API)", state: "failed" }, { name: "BEA", state: "partial" }]), "2026-12-01", NINE);
  assert.equal(c.state, "none_today");
  assert.equal(c.releases, "Nothing scheduled today on the desk's calendar.");
  assert.equal(c.missing, "Not read: Nasdaq (unofficial API), BEA (in part). A release from there would be missing from this line.");
});

test("loading says nothing; a failed read and a weekend are said as such", () => {
  assert.deepEqual(todayCalendar(null, "2026-12-01", NINE, { loading: true }), { state: "loading", releases: null, earnings: null, missing: null });
  assert.equal(todayCalendar(null, "2026-12-01", NINE, { failed: true }).releases, "Today's calendar: not read just now.");
  assert.equal(todayCalendar(null, "2026-12-01", NINE).state, "unavailable");
  const wk = todayCalendar(week([]), "2026-12-05", NINE);
  assert.equal(wk.state, "no_day");
  assert.match(wk.releases!, /^No calendar for today/);
});

test("earnings with no time given are said so; no line says what a release will do", () => {
  const c = todayCalendar(week([ev({ kind: "EARN", title: "NIO TBD", ticker: "NIO", note: "TBD", timeLabel: "TBD" }), ev({ longTitle: "ISM Manufacturing PMI · 10:00 AM ET" })]), "2026-12-01", NINE);
  assert.equal(c.earnings, "Earnings today, from the desk's watch list only: time not given NIO.");
  assert.doesNotMatch(`${c.releases} ${c.earnings}`, /expect|watch for|should|risk|bull|bear|move the/i);
});

test("the lines are under the VIX line on Signals and read the calendar the Models tab already uses", () => {
  const d = readFileSync(new URL("../../client/src/components/TodayCalendarLines.tsx", import.meta.url), "utf8");
  assert.match(d, /queryKey: \["\/api\/econ-week", "today"\]/);
  assert.match(d, /data-testid="today-calendar"/);
  assert.match(d, /enabled: active/);
  const p = readFileSync(new URL("../../client/src/pages/dashboard.tsx", import.meta.url), "utf8");
  assert.ok(p.indexOf("today-vix-line") < p.indexOf("<TodayCalendarLines"));
});
