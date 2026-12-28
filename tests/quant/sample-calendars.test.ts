// The sample edition's release calendars come from fixtures (server/sampleCalendars.ts, server/fixtures/calendars),
// never from the network. The scan's base-versus-head layout checks flaked because the sample edition read bls.gov,
// bea.gov and the Nasdaq calendar from the CI runner: when one server's read failed and the other's did not, the
// Trade Desk playbook card gained a 24-word "Scheduled releases today: not known" note on one build only (W8,
// 83.375 px at 390 px). Every test here answers fetch with a throw, so any request fails the test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blockIndex, fillPeriod, sampleIcsEvents, sampleNasdaqRows, sampleTreasuryJson, templateDate, SAMPLE_BLOCK_START } from "../../server/sampleCalendars";
import { readBlsCalendar, readBeaCalendar, readNasdaqEcon, readTreasuryAuctions, readFeed, readEdgarCurrent8K, HEADLINE_FEEDS } from "../../server/sources/official";
import { buildNewsSnapshot, fetchMarketHeadlineFeed } from "../../server/news";
import { buildEconWeek } from "../../server/econWeek";
import { getEarnings } from "../../server/earnings";
import { cnnFearGreed, gatherSocial } from "../../server/sources";
import { eventsOnEtDate, releaseCalendarNote } from "../../shared/playbookEvents";
import { etDate, isTradingDay, addDays } from "../../shared/exchangeCalendar";

const realFetch = globalThis.fetch;
const realNow = Date.now;
const calls: string[] = [];
const throwingFetch = (async (u: any) => { calls.push(String(u?.url ?? u)); throw new Error("network call in the sample edition"); }) as typeof fetch;

/** Runs `fn` as the sample edition at `atMs` (Date.now only), with a fetch that throws and records the call. */
async function asSample<T>(atMs: number, fn: () => Promise<T>): Promise<T> {
  const prevEd = process.env.BATCAVE_EDITION;
  process.env.BATCAVE_EDITION = "demo";
  globalThis.fetch = throwingFetch;
  Date.now = () => atMs;
  try { return await fn(); } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
    if (prevEd == null) delete process.env.BATCAVE_EDITION; else process.env.BATCAVE_EDITION = prevEd;
  }
}

// Monday 2026-12-21, 10:30 AM ET (the demo clock's usual time), and a Wednesday months later.
const MON = Date.parse("2026-12-21T15:30:00Z");
const LATER = Date.parse("2027-06-16T14:00:00Z");

test("sample: the template block maps every date to the same weekday in the block", () => {
  assert.equal(blockIndex(SAMPLE_BLOCK_START), 0);
  assert.equal(templateDate("2026-12-21"), "2026-12-21");
  assert.equal(templateDate("2027-01-18"), "2026-12-21");
  assert.equal(templateDate("2026-11-29"), "2026-12-27"); // the Sunday before the block maps to its last day
  for (const d of ["2027-03-03", "2028-07-14", "2026-10-05"]) {
    const t = templateDate(d);
    assert.equal(new Date(`${t}T12:00:00Z`).getUTCDay(), new Date(`${d}T12:00:00Z`).getUTCDay(), d);
    assert.ok(t >= SAMPLE_BLOCK_START && t < addDays(SAMPLE_BLOCK_START, 28), d);
  }
  assert.equal(fillPeriod("CPI for {REF_MONTH}; {REF_QUARTER}; {REF_MON}", "2027-01-13"), "CPI for December 2026; Fourth Quarter 2026; Dec/2026");
  // JOLTS and trade lag two months; GDP rotates advance, second, third by the month of the quarter.
  assert.equal(fillPeriod("JOLTS for {REF_MONTH2}", "2026-12-01"), "JOLTS for October 2026");
  assert.equal(fillPeriod("{REF_MONTH2}", "2027-01-05"), "November 2026");
  assert.equal(fillPeriod("{REF_MONTH2}", "2027-02-02"), "December 2026");
  assert.equal(fillPeriod("{GDP_ESTIMATE} Estimate, {REF_QUARTER}", "2027-01-28"), "Advance Estimate, Fourth Quarter 2026");
  assert.equal(fillPeriod("{GDP_ESTIMATE}", "2027-02-25"), "Second");
  assert.equal(fillPeriod("{GDP_ESTIMATE}", "2026-12-22"), "Third");
});

test("sample: reference periods on the fixture titles", () => {
  const bls = sampleIcsEvents("bls.ics", MON);
  const bea = sampleIcsEvents("bea.ics", MON);
  const on = (list: typeof bls, day: string, re: RegExp) => list.find((e) => etDate(e.startMs) === day && re.test(e.summary))?.summary;
  assert.equal(on(bls, "2026-12-01", /^Job Openings/), "Job Openings and Labor Turnover Survey for October 2026");
  assert.equal(on(bls, "2026-12-10", /^Consumer Price/), "Consumer Price Index for November 2026");
  assert.equal(on(bea, "2026-12-03", /International Trade/), "U.S. International Trade in Goods and Services, October 2026");
  // GDP is not "Third Estimate" every four weeks.
  const gdp = sampleIcsEvents("bea.ics", Date.parse("2027-03-01T15:00:00Z")).filter((e) => /^Gross Domestic Product/.test(e.summary)).map((e) => e.summary.replace(/\), .*/, ")"));
  assert.ok(new Set(gdp).size >= 2, gdp.join("; "));
  for (const e of [...bls, ...bea]) assert.doesNotMatch(e.summary, /\{[A-Z_0-9]+\}/, e.summary);
});

test("sample: every fixture row and source is marked as a sample where it shows", async () => {
  const news = await asSample(MON, () => buildNewsSnapshot());
  const fixture = news.calendar.filter((e) => ["bls_calendar", "bea_calendar", "nasdaq_econ", "treasury_auctions"].includes(String(e.sourceId)));
  assert.ok(fixture.length > 20);
  for (const e of fixture) {
    assert.equal(e.sample, true, e.id);
    assert.match(e.source, /\(sample fixture\)$/, e.id);
  }
  for (const id of ["bls_calendar", "bea_calendar", "nasdaq_econ", "treasury_auctions"]) {
    const st = news.sources.find((x) => x.id === id)!;
    assert.equal(st.sample, true, id);
    assert.match(st.name, /\(sample fixture\)$/, id);
    assert.match(String(st.reason), /sample fixture/, id);
  }
  // The Trade Desk "Scheduled releases today" row (eventsOnEtDate): each sample release says so.
  // GDP day: the ranking is by release type (V28), and Monday's fixture row is not one the playbook lists.
  const today = eventsOnEtDate(news.calendar, "2026-12-22");
  assert.ok(today.length > 0);
  for (const ev of today) assert.match(ev.label, /\(sample\)$/, ev.label);
  // A live row (no sample flag) is unchanged.
  assert.equal(eventsOnEtDate([{ kind: "ECON", title: "Consumer Price Index for November 2026", when: Math.floor(MON / 1000), whenLabel: "x", importance: "HIGH", family: "CPI" }], "2026-12-21")[0].label, "CPI");
  // The Models events (econ-week): every fixture chip's long title and source say so.
  const week = await asSample(MON, () => buildEconWeek("2026-12-21"));
  const chips = week.days.flatMap((d) => d.events).filter((c) => c.kind !== "FOMC" && !c.estimated);
  assert.ok(chips.length > 5);
  for (const c of chips) {
    if (c.source === "Federal Reserve schedule (hardcoded copy)") continue;
    assert.equal(c.sample, true, c.id);
    assert.match(c.longTitle, / · sample fixture$/, c.id);
  }
  assert.ok(week.sources!.filter((s) => s.name !== "Cadence rule (estimate)").every((s) => /\(sample fixture\)$/.test(s.name)));
  assert.match(week.source, /^sample fixtures: /);
});

test("sample: earnings rows are sample dates with no figures", async () => {
  const raw = JSON.parse(readFileSync("server/fixtures/calendars/nasdaq-earnings.json", "utf8"));
  for (const [day, rows] of Object.entries(raw)) {
    if (day === "_about") continue;
    for (const r of rows as any[]) {
      assert.equal(r.sample, true, r.symbol);
      assert.match(r.name, /\(sample date\)$/, r.symbol);
      for (const f of ["epsForecast", "noOfEsts", "marketCap", "lastYearEPS", "lastYearRptDt"]) assert.equal(r[f], "", `${r.symbol} ${f}`);
    }
  }
  const e = await asSample(MON + 86_400_000 * 30, () => getEarnings("monthly"));
  const rows = e.weeks.flatMap((w) => w.days.flatMap((d) => d.rows));
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.equal(r.epsForecast, null);
    assert.equal(r.numEstimates, null);
    assert.equal(r.marketCap, null);
    assert.match(r.company, /\(sample date\)$/);
  }
});

test("sample: no hardcoded CPI or jobs-report rows beside the fixture ones", async () => {
  for (const at of [MON, Date.parse("2027-04-14T15:00:00Z"), Date.parse("2027-08-03T15:00:00Z")]) {
    const news = await asSample(at, () => buildNewsSnapshot());
    const fam = news.calendar.filter((e) => e.kind === "ECON" && (e.family === "CPI" || e.family === "NFP"));
    assert.ok(fam.length > 0);
    for (const e of fam) assert.equal(e.sample, true, `${e.id} ${e.source}`);
    assert.ok(!news.calendar.some((e) => e.tier === "computed" && e.kind === "ECON"), "no computed ECON row in the sample");
    // One CPI per 28-day copy of the block: never two within three weeks.
    const cpiDays = [...new Set(fam.filter((e) => e.family === "CPI").map((e) => etDate(e.when * 1000)))].sort();
    for (let i = 1; i < cpiDays.length; i++) assert.ok(Date.parse(cpiDays[i]) - Date.parse(cpiDays[i - 1]) >= 21 * 86_400_000, cpiDays.join(", "));
  }
});

test("sample: the BLS, BEA, Nasdaq and Treasury readers make no network call", async () => {
  calls.length = 0;
  await asSample(MON, async () => {
    const [bls, bea, nq, tr] = await Promise.all([readBlsCalendar(), readBeaCalendar(), readNasdaqEcon(["2026-12-21", "2026-12-22", "2026-12-23"]), readTreasuryAuctions("2026-12-20")]);
    for (const [name, r] of [["bls", bls], ["bea", bea], ["nasdaq", nq], ["treasury", tr]] as const) {
      assert.equal(r.state, "fresh", name);
      assert.ok(r.value, name);
    }
    assert.ok((bls.value as any[]).length > 10 && (bea.value as any[]).length > 5);
    assert.ok((nq.value as any).rows.some((x: any) => x.date === "2026-12-21" && x.time === "08:30"), "Nasdaq times read as Eastern");
    assert.equal((nq.value as any).failedDays, 0);
    assert.ok((tr.value as any[]).some((a) => a.auctionDate === "2026-12-21"));
  });
  assert.deepEqual(calls, []);
});

test("sample: every source on the news snapshot is read with no network call, and no release calendar fails", async () => {
  calls.length = 0;
  const news = await asSample(MON, () => buildNewsSnapshot());
  assert.deepEqual(calls, [], `requests made: ${calls.join(", ")}`);
  const byId = new Map(news.sources.map((s) => [s.id, s]));
  for (const id of ["bls_calendar", "bea_calendar", "nasdaq_econ", "treasury_auctions"]) assert.equal(byId.get(id)?.state, "ok", id);
  for (const f of HEADLINE_FEEDS) assert.equal(byId.get(f.id)?.state, "not_configured", f.id);
  assert.ok(!news.sources.some((s) => s.state === "failed"), "no failed source");
  assert.match(news.filings.note, /sample edition/);
});

test("sample: today has releases, and the playbook note is never the 'not known' variant", async () => {
  // Every trading day over a year and a half: the note is null (no release calendar failed) and today lists releases.
  for (let d = "2026-11-02"; d < "2027-11-01"; d = addDays(d, 1)) {
    if (!isTradingDay(d)) continue;
    const at = Date.parse(`${d}T15:30:00Z`);
    const news = await asSample(at, () => buildNewsSnapshot());
    // Importance comes from the release type (V28), so an ordinary day has releases but may have none at HIGH; the
    // playbook then lists none, and the note stays off because every calendar was read.
    assert.ok(news.calendar.some((e) => e.sample === true && etDate(e.when * 1000) === d), `${d}: no release today`);
    assert.equal(releaseCalendarNote(news.sources), null, d);
    if (d > "2027-01-15") d = addDays(d, 9); // a spot check every ten days past the first weeks
  }
  assert.deepEqual(calls, []);
});

test("sample: two reads on the same date are identical, and other dates are a function of the date", async () => {
  const a = await asSample(MON, () => buildNewsSnapshot());
  const b = await asSample(MON + 7 * 60_000, () => buildNewsSnapshot());
  assert.deepEqual(b.calendar, a.calendar);
  assert.deepEqual(b.sources.map((s) => [s.id, s.state, s.items, s.fetchedAtUtc]), a.sources.map((s) => [s.id, s.state, s.items, s.fetchedAtUtc]));
  assert.deepEqual(sampleIcsEvents("bls.ics", LATER), sampleIcsEvents("bls.ics", LATER + 3600_000));
  assert.deepEqual(sampleTreasuryJson(LATER), sampleTreasuryJson(LATER + 3600_000));
  assert.deepEqual(sampleNasdaqRows("nasdaq-econ.json", "2027-06-16"), sampleNasdaqRows("nasdaq-econ.json", "2027-06-16"));
  // A copy that lands on a market holiday is dropped (2026-12-25, and 2027-07-05 observed for the Fourth).
  assert.deepEqual(sampleNasdaqRows("nasdaq-econ.json", "2026-12-25"), []);
  assert.ok(!sampleIcsEvents("bls.ics", MON).some((e) => etDate(e.startMs) === "2026-12-25"));
  // Titles carry the reference period of the date they land on.
  assert.ok(sampleIcsEvents("bls.ics", LATER).some((e) => /^Consumer Price Index for (April|May|June) 2027$/.test(e.summary)));
  const w1 = await asSample(MON, () => buildEconWeek("2026-12-21"));
  const w2 = await asSample(MON + 60_000, () => buildEconWeek("2026-12-21"));
  assert.deepEqual(w2.days, w1.days);
  assert.ok(w1.sources!.every((s) => s.state === "ok"), JSON.stringify(w1.sources));
  assert.ok(w1.days[0].events.length > 0, "the Monday of the week has events");
  assert.deepEqual(calls, []);
});

test("sample: earnings, Fear & Greed, StockTwits and the headline feeds make no network call", async () => {
  calls.length = 0;
  await asSample(MON, async () => {
    const e = await getEarnings("weekly");
    assert.equal(e.sourceInfo.state, "ok");
    assert.ok(e.totalReports > 0);
    assert.equal(await cnnFearGreed(), null);
    const s = await gatherSocial();
    assert.equal(s.status, "unavailable");
    assert.ok(s.sources!.every((x) => /sample edition/.test(x.name)));
    const h = await fetchMarketHeadlineFeed();
    assert.equal(h.status, "unavailable");
    assert.match(h.note, /sample edition/);
    assert.equal((await readFeed(HEADLINE_FEEDS[0])).state, "not_configured");
    assert.equal((await readEdgarCurrent8K()).state, "not_configured");
  });
  assert.deepEqual(calls, []);
});

test("live: the calendar readers still read the network, unchanged (the sample branch is the only addition)", async () => {
  const prevEd = process.env.BATCAVE_EDITION;
  delete process.env.BATCAVE_EDITION;
  const seen: string[] = [];
  globalThis.fetch = (async (u: any) => {
    seen.push(String(u));
    return new Response("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:x\nDTSTART:20261222T133000Z\nSUMMARY:Consumer Price Index for November 2026\nEND:VEVENT\nEND:VCALENDAR\n", { status: 200 });
  }) as typeof fetch;
  try {
    const r = await readBlsCalendar();
    assert.deepEqual(seen, ["https://www.bls.gov/schedule/news_release/bls.ics"]);
    assert.equal(r.state, "fresh");
    assert.equal(r.value?.[0].summary, "Consumer Price Index for November 2026");
  } finally {
    globalThis.fetch = realFetch;
    if (prevEd != null) process.env.BATCAVE_EDITION = prevEd;
  }
  // Source pin: each live path is the code it was before, behind one sample check.
  const src = readFileSync("server/sources/official.ts", "utf8");
  for (const pin of [
    'return cache.get("ics:bls", t, 7 * DAY, async () => {',
    'parseIcs(await fetchText("https://www.bls.gov/schedule/news_release/bls.ics", govUserAgent(), "text/calendar, */*"))',
    'return cache.get("ics:bea", t, 7 * DAY, async () => {',
    'parseIcs(await fetchText("https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics", govUserAgent(), "text/calendar, */*"))',
    'const r = await cache.get("api:treasury_auctions", t, DAY, async () => {',
    'JSON.parse(await fetchText(url, BROWSER_UA, "application/json", 5000))',
    'return cache.get(`nasdaq:econ:${dates[0]}:${dates.length}`, ttl("nasdaq_econ"), 6 * 60 * 60_000, read);',
  ]) assert.ok(src.includes(pin), pin);
  for (const fn of ["readBlsCalendar", "readBeaCalendar", "readFeed", "readEdgarCurrent8K", "readEdgarWatchlist"]) {
    const body = src.slice(src.indexOf(`export async function ${fn}(`));
    assert.match(body.split("\n")[1], /^\s+if \(isSampleEdition\(\)\) return /, `${fn}: the sample check comes first`);
  }
  const earn = readFileSync("server/earnings.ts", "utf8");
  assert.ok(earn.includes("if (isSampleEdition()) j = await sampleNasdaqJson(url);\n  else {"));
  const week = readFileSync("server/econWeek.ts", "utf8");
  assert.ok(week.includes("if (isSampleEdition()) j = await sampleNasdaqJson(url).catch(() => null);\n      else {"));
});
