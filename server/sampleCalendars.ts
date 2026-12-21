// server/sampleCalendars.ts
//
// The sample edition's release calendars and context sources (BATCAVE_EDITION=demo), with no network.
//
// Why: the sample edition used to read the BLS and BEA iCalendar files, the Nasdaq economic and earnings calendars
// and the Treasury auction list from the internet. On a CI runner those requests fail on one server and not on
// another (10 s timeouts, failures cached for the source's TTL), so two builds served at the same moment drew
// different pages: the Trade Desk playbook card gained a 24-word "Scheduled releases today: not known" note on one
// build only (83.375 px at 390 px). The sample now reads written fixtures in server/fixtures/calendars through the
// same parsers the live edition uses, like the sample insider filings (server/insiderSample.ts, server/fixtures/sec).
//
// Dates: each fixture is a four-week template block, Monday 2026-11-30 to Friday 2026-12-25 (Eastern). A date maps
// to the template day 28*k days before it (same weekday, same place in the block), so the sample has a full calendar
// around every date, and the fixture rows are a function of the Eastern date alone (the demo clock moves it with the
// rest of the sample). What a page shows still depends on the hour: the news calendar keeps events from six hours
// back, so a morning release drops off the list later in the day, as it does in the live edition. A copy that lands
// on a market holiday is dropped. Release titles carry the reference period of the date they land on ({REF_MONTH}:
// the month before; {REF_MONTH2}: two months before, for JOLTS and trade; {REF_QUARTER}: the quarter before;
// {GDP_ESTIMATE}: Advance, Second or Third by the month of the quarter).
//
// Every row is marked as a sample where it shows: calendar events carry sample: true and "(sample fixture)" after
// the source name, the source panel names each fixture source "(sample fixture)", and earnings rows are sample
// dates with no figures (no EPS forecast, estimate count or market cap).
//
// The live and investor editions never call anything here (each reader checks isSampleEdition() first).
// Imports stay light (no database, no network package) so tests load it directly.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { editionFromEnv } from "../shared/edition";
import { addDays, etClock, etDate, isTradingDay, type IsoDate } from "../shared/exchangeCalendar";
import { etEpochMs } from "./etTime";
import { parseIcs, type IcsEvent } from "./sources/parse";

/** The sample edition, read at call time (tests set BATCAVE_EDITION per case). */
export function isSampleEdition(env: Record<string, string | undefined> = process.env): boolean {
  return editionFromEnv(env) === "demo";
}

/** First day of the template block (a Monday) and its length. */
export const SAMPLE_BLOCK_START: IsoDate = "2026-11-30";
export const SAMPLE_BLOCK_DAYS = 28;

const DAY_MS = 86_400_000;
const isoMs = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((isoMs(b) - isoMs(a)) / DAY_MS);

/** Which 28-day copy of the block a date sits in (0 = the block itself). */
export function blockIndex(iso: IsoDate): number {
  return Math.floor(daysBetween(SAMPLE_BLOCK_START, iso) / SAMPLE_BLOCK_DAYS);
}

/** The template day for a date: same weekday, same place in the block. */
export function templateDate(iso: IsoDate): IsoDate {
  return addDays(iso, -SAMPLE_BLOCK_DAYS * blockIndex(iso));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const QUARTERS = ["First", "Second", "Third", "Fourth"];

/** Fills the reference-period tokens for a release on `iso`. */
export function fillPeriod(text: string, iso: IsoDate): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7)) - 1;
  const pm = (m + 11) % 12;
  const py = m === 0 ? y - 1 : y;
  const q = Math.floor(m / 3);
  const pq = (q + 3) % 4;
  const qy = q === 0 ? y - 1 : y;
  return text
    .replace(/\{REF_MONTH\}/g, `${MONTHS[pm]} ${py}`)
    .replace(/\{REF_MONTH2\}/g, `${MONTHS[(m + 10) % 12]} ${m <= 1 ? y - 1 : y}`)
    .replace(/\{REF_MON\}/g, `${MONTHS[pm].slice(0, 3)}/${py}`)
    .replace(/\{REF_QUARTER\}/g, `${QUARTERS[pq]} Quarter ${qy}`)
    // GDP: the advance estimate in the first month of a quarter, then the second and third (BEA's usual order).
    .replace(/\{GDP_ESTIMATE\}/g, ["Advance", "Second", "Third"][m % 3]);
}

// ── Fixture files ──────────────────────────────────────────────────────────

export function calendarFixtureDir(): string | null {
  const here = typeof __dirname === "string" ? __dirname : null;
  const tries = [path.resolve(process.cwd(), "server/fixtures/calendars"), ...(here ? [path.resolve(here, "../server/fixtures/calendars"), path.resolve(here, "fixtures/calendars")] : [])];
  return tries.find((d) => existsSync(path.join(d, "bls.ics"))) ?? null;
}

const fileCache = new Map<string, string>();
function fixtureText(name: string): string {
  const hit = fileCache.get(name);
  if (hit != null) return hit;
  const dir = calendarFixtureDir();
  if (!dir) throw new Error("the sample calendars (server/fixtures/calendars) are not on this server");
  const text = readFileSync(path.join(dir, name), "utf8");
  fileCache.set(name, text);
  return text;
}
const fixtureJson = (name: string): any => JSON.parse(fixtureText(name));

/** A sample read, in the shape of a fresh SourceCache read. Read time: the start of the Eastern day (fixed for a date). */
export interface SampleRead<T> { value: T; fetchedAtMs: number; state: "fresh"; error: null }
export function sampleRead<T>(value: T, nowMs: number = Date.now()): SampleRead<T> {
  return { value, fetchedAtMs: etEpochMs(etDate(nowMs), 0, 0), state: "fresh", error: null };
}

// ── BLS and BEA (iCalendar) ────────────────────────────────────────────────

/** Copies of the block placed around today: one before, three after (about four weeks back, sixteen ahead). */
const ICS_COPIES_BEFORE = 1;
const ICS_COPIES_AFTER = 4;

export function sampleIcsEvents(file: "bls.ics" | "bea.ics", nowMs: number = Date.now()): IcsEvent[] {
  const template = parseIcs(fixtureText(file));
  const k0 = blockIndex(etDate(nowMs));
  const out: IcsEvent[] = [];
  for (let k = k0 - ICS_COPIES_BEFORE; k <= k0 + ICS_COPIES_AFTER; k++) {
    for (const e of template) {
      const c = etClock(e.startMs);
      const day = addDays(c.date, SAMPLE_BLOCK_DAYS * k);
      if (!isTradingDay(day)) continue;
      out.push({
        uid: `${e.uid}@${day}`,
        summary: fillPeriod(e.summary, day),
        startMs: e.timed ? etEpochMs(day, c.hh, c.mm) : etEpochMs(day, 0, 0),
        timed: e.timed,
      });
    }
  }
  out.sort((a, b) => a.startMs - b.startMs || (a.uid < b.uid ? -1 : 1));
  return out;
}

export function sampleBlsCalendar(nowMs: number = Date.now()): SampleRead<IcsEvent[]> {
  return sampleRead(sampleIcsEvents("bls.ics", nowMs), nowMs);
}
export function sampleBeaCalendar(nowMs: number = Date.now()): SampleRead<IcsEvent[]> {
  return sampleRead(sampleIcsEvents("bea.ics", nowMs), nowMs);
}

// ── Nasdaq economic and earnings calendars (per-date JSON) ─────────────────

/** The fixture's raw rows for one date (the API's row shape), periods filled; none on a market holiday. */
export function sampleNasdaqRows(file: "nasdaq-econ.json" | "nasdaq-earnings.json", iso: IsoDate): any[] {
  if (!isTradingDay(iso)) return [];
  const rows: any[] = fixtureJson(file)[templateDate(iso)] ?? [];
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" ? fillPeriod(v, iso) : v])));
}

/** A fetch that answers the Nasdaq calendar URLs from the fixtures, so the live parsing code runs unchanged. */
export async function sampleNasdaqJson(url: string): Promise<any> {
  const u = new URL(url);
  const date = u.searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("sample calendar: no date in the request");
  if (u.pathname === "/api/calendar/economicevents") return { data: { rows: sampleNasdaqRows("nasdaq-econ.json", date) } };
  if (u.pathname === "/api/calendar/earnings") return { data: { rows: sampleNasdaqRows("nasdaq-earnings.json", date) } };
  throw new Error(`sample calendar: no fixture for ${u.pathname}`);
}

// ── Treasury auctions (Fiscal Data upcoming_auctions) ──────────────────────

const AUCTION_DATE_FIELDS = ["record_date", "announcemt_date", "auction_date", "issue_date"] as const;

/** The API's JSON body ({ data: rows }) for the copies of the block around today. */
export function sampleTreasuryJson(nowMs: number = Date.now()): { data: any[] } {
  const template: any[] = fixtureJson("treasury-auctions.json").data ?? [];
  const k0 = blockIndex(etDate(nowMs));
  const data: any[] = [];
  for (let k = k0 - 1; k <= k0 + 2; k++) {
    for (const row of template) {
      const shifted: any = { ...row };
      for (const f of AUCTION_DATE_FIELDS) if (typeof row[f] === "string") shifted[f] = addDays(row[f], SAMPLE_BLOCK_DAYS * k);
      if (!isTradingDay(shifted.auction_date)) continue;
      data.push(shifted);
    }
  }
  return { data };
}

// ── Sources the sample edition does not read ───────────────────────────────

/** The reason shown where the sample edition skips a third-party source (headlines, posts, CNN, SEC feeds). */
export const SAMPLE_NOT_READ = "not read in the sample edition (it makes no network requests)";

/** The mark on every fixture row and source where it shows. */
export const SAMPLE_FIXTURE = "sample fixture";
/** A calendar row from a fixture: the source says so, and sample: true. */
export function markSample<T extends { source: string }>(e: T): T & { sample: true } {
  return { ...e, source: e.source.includes(SAMPLE_FIXTURE) ? e.source : `${e.source} (${SAMPLE_FIXTURE})`, sample: true };
}
/** The news sources the sample edition answers from fixtures. */
export const SAMPLE_FIXTURE_SOURCE_IDS: readonly string[] = ["bls_calendar", "bea_calendar", "nasdaq_econ", "treasury_auctions"];
