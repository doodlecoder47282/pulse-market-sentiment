// Today's scheduled releases and earnings, as two plain lines under the Signals Today card (sheet phase 2;
// owner 2026-12-01: the friend's sheet carried "10:00 ISM manufacturing, JOLTS ... Earnings: CPRT before the
// open; MRVL after the close").
//
// Read from the week calendar the Models tab already uses (/api/econ-week): official BLS and BEA calendars,
// the Federal Reserve schedule, Nasdaq's unofficial calendar, and date ESTIMATES by cadence rule. No Schwab
// request. What a line may say is limited by that:
//   - an estimated date is said to be an estimate;
//   - earnings are only a fixed list of 18 large companies (the Mag 7 and 11 others), and the line says so;
//   - a source that was not read is named, because a missing release then looks like a quiet day;
//   - nothing says what a release will do to the market.

export interface CalendarEvent {
  kind: string;
  title: string;
  longTitle: string;
  importance: "HIGH" | "MED" | "LOW";
  /** Epoch seconds. */
  when: number;
  timeLabel: string;
  ticker?: string;
  note?: string;
  source?: string;
  estimated?: boolean;
  /** Release family (CPI, NFP, PCE ...) when the calendar could classify the row. */
  family?: string | null;
}
export interface CalendarWeek {
  days: Array<{ iso: string; events: CalendarEvent[] }>;
  sources?: Array<{ name: string; state: "ok" | "stale" | "failed" | "partial"; note?: string }>;
}

export interface TodayCalendar {
  state: "ok" | "none_today" | "no_day" | "unavailable" | "loading";
  releases: string | null;
  earnings: string | null;
  /** Sources that were not read, named; null when all were. */
  missing: string | null;
  /** Said when releases on the line have no clock time: how many. */
  timesNote: string | null;
  /** The calendar's own diagnostic about its times (field names it sent); for a tooltip, not for the card's text. */
  timesDetail: string | null;
  /**
   * The same day in one short line for the card (straight alpha, owner 2026-12-08): "Today: 9 releases, first
   * 8:30 AM · no tracked earnings". The lines above stay, word for word, in the card's Details. Not read, none
   * today and no calendar for the day are said apart. Null while loading.
   */
  chip: string | null;
}

export const CALENDAR_MAX_RELEASES = 5;

/** "ISM Manufacturing PMI" from "ISM Manufacturing PMI · 10:00 AM ET · Nasdaq (unofficial)". */
function nameOf(e: CalendarEvent): string {
  return (e.longTitle || e.title || "").split(" · ")[0].trim() || e.title;
}
/**
 * "10:00 AM" from the calendar's own label, which is written "10:00am et" (server/econWeek.ts
 * formatTimeLabel); "" for "time TBA", "all day" and the earnings tags, which carry no clock time.
 */
export function clockOf(e: Pick<CalendarEvent, "timeLabel">): string {
  const m = /^(\d{1,2}):(\d{2})\s*([ap])\.?m\b/i.exec((e.timeLabel || "").trim());
  return m ? `${Number(m[1])}:${m[2]} ${m[3].toUpperCase()}M` : "";
}

/**
 * The fixed list the calendar's earnings come from (server/econWeek.ts EARNINGS_WATCHLIST): 19 tickers, which
 * is 18 companies (Alphabet has two), the Mag 7 and 11 others.
 */
export const EARNINGS_LIST_TICKERS = 19;
export const EARNINGS_LIST_COMPANIES = 18;
export const EARNINGS_LIST_WORDS = `the ${EARNINGS_LIST_COMPANIES} large companies the desk tracks (the Mag 7 and ${EARNINGS_LIST_COMPANIES - 7} others)`;
const rank = { HIGH: 0, MED: 1, LOW: 2 } as const;

export function todayCalendar(week: CalendarWeek | null | undefined, todayIso: string, nowMs: number, opts: { loading?: boolean; failed?: boolean } = {}): TodayCalendar {
  const empty = { releases: null, earnings: null, missing: null, timesNote: null, timesDetail: null, chip: null };
  if (opts.loading) return { state: "loading", ...empty };
  if (opts.failed || !week || !Array.isArray(week.days)) return { state: "unavailable", ...empty, releases: "Today's calendar: not read just now.", chip: "Today's calendar: not read" };
  const bad = (week.sources ?? []).filter((s) => s.state === "failed" || s.state === "partial").map((s) => `${s.name}${s.state === "partial" ? " (in part)" : ""}`);
  const missing = bad.length ? `Not read: ${bad.join(", ")}. A release from there would be missing from this line.` : null;
  const day = week.days.find((d) => d.iso === todayIso);
  if (!day) return { state: "no_day", releases: "No calendar for today: the calendar covers Monday to Friday of this week.", earnings: null, missing, timesNote: null, timesDetail: null, chip: bad.length ? `No calendar for today · not read: ${bad.join(", ")}` : "No calendar for today" };

  const earn = day.events.filter((e) => e.kind === "EARN");
  // An estimate (a date worked out by cadence rule) is dropped when the calendar has the real release that day:
  // by release family when both rows carry one (the names differ: "Consumer Price Index" and "CPI"), else by
  // name. Seen 2026-12-01: "ISM Manufacturing PMI (date is an estimate)" beside the real row. A real row with
  // no usable name matches nothing.
  const norm = (e: CalendarEvent) => nameOf(e).toLowerCase().replace(/&nbsp;/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  const all = day.events.filter((e) => e.kind !== "EARN");
  const realRows = all.filter((e) => !e.estimated);
  const realNames = realRows.map(norm).filter((n) => n.length > 0);
  const realFamilies = new Set(realRows.map((e) => e.family).filter((f): f is string => !!f));
  const econ = all.filter((e) => {
    if (!e.estimated) return true;
    if (e.family && realFamilies.has(e.family)) return false;
    const n = norm(e);
    return !(n.length > 0 && realNames.some((r) => r === n || r.includes(n) || n.includes(r)));
  });
  let releases: string | null = null;
  let timesNote: string | null = null;
  let timesDetail: string | null = null;
  if (econ.length) {
    // Which releases are named. When any carries a clock time, only timed ones are named, in time order, and
    // the untimed are counted (seen 2026-12-01: four untimed rows, two of them bill auctions, filled the line
    // and pushed the timed ones out). When none carries a time, rows the calendar could classify as a known
    // release come before the rest (auctions and the like). Within each, the calendar's own importance.
    const timedRows = econ.filter((e) => clockOf(e));
    const pool = timedRows.length ? timedRows : [...econ].sort((a, b) => (a.family ? 0 : 1) - (b.family ? 0 : 1));
    const kept = [...pool].sort((a, b) => (timedRows.length ? 0 : (a.family ? 0 : 1) - (b.family ? 0 : 1)) || rank[a.importance] - rank[b.importance] || a.when - b.when)
      .slice(0, CALENDAR_MAX_RELEASES).sort((a, b) => (timedRows.length ? a.when - b.when : 0));
    const item = (e: CalendarEvent) => {
      const t = clockOf(e);
      const out = e.when * 1000 <= nowMs && t ? ", already out" : "";
      return `${t ? `${t} ` : ""}${nameOf(e)}${e.estimated ? " (date is an estimate)" : ""}${out}`;
    };
    const more = econ.length - kept.length;
    releases = `Scheduled today (ET): ${kept.map(item).join("; ")}${more > 0 ? `; and ${more} more on the Models tab` : ""}.`;
    const untimed = econ.length - timedRows.length;
    if (untimed > 0) {
      timesNote = `${untimed} of today's ${econ.length} releases came with no clock time from the calendar${timedRows.length ? ", and are counted, not named" : ""}.`;
      timesDetail = (week.sources ?? []).map((x) => x.note).filter((n): n is string => !!n && /clock time/.test(n))[0] ?? null;
    }
  }
  let earnings: string | null = null;
  // A source the server holds from an earlier read (state "stale") is said as not current, never as not read
  // (review of #351).
  const earnStale = (week.sources ?? []).some((x) => /earnings/i.test(x.name) && x.state === "stale");
  let earnChip = earnStale ? "tracked earnings not current" : "tracked earnings not read";
  if (earn.length) {
    const tick = earn.map((e) => e.ticker ?? e.title).sort();
    earnChip = `${tick.length <= 3 ? `tracked earnings: ${tick.join(", ")}` : `${tick.length} tracked earnings`}${earnStale ? " · not current" : ""}`;
    const names = (tag: string) => earn.filter((e) => (e.note ?? "") === tag).map((e) => e.ticker ?? e.title).sort();
    const parts: string[] = [];
    const bmo = names("BMO"), ac = names("AC");
    const other = earn.filter((e) => e.note !== "BMO" && e.note !== "AC").map((e) => e.ticker ?? e.title).sort();
    if (bmo.length) parts.push(`before the open ${bmo.join(", ")}`);
    if (ac.length) parts.push(`after the close ${ac.join(", ")}`);
    if (other.length) parts.push(`time not given ${other.join(", ")}`);
    earnings = `Earnings today among ${EARNINGS_LIST_WORDS}: ${parts.join("; ")}. Other companies are not listed here.`;
  } else if ((week.sources ?? []).some((x) => /earnings/i.test(x.name) && x.state === "ok")) {
    // Read, and none of the list reports: said, so an empty line is not taken for "no earnings today".
    earnings = `None of ${EARNINGS_LIST_WORDS} report today. Other companies are not listed here.`;
    earnChip = "no tracked earnings";
  }
  const stale = (week.sources ?? []).filter((s) => s.state === "stale" && !(earnStale && /earnings/i.test(s.name))).map((s) => s.name);
  const notRead = `${bad.length ? ` · not read: ${bad.join(", ")}` : ""}${stale.length ? ` · not current: ${stale.join(", ")}` : ""}`;
  let first: string | null = null;
  for (const e of [...econ].sort((a, b) => a.when - b.when)) { const t = clockOf(e); if (t) { first = t; break; } }
  const relChip = econ.length ? `Today: ${econ.length} ${econ.length === 1 ? "release" : "releases"}${first ? `, first ${first}` : ", no clock time"}` : "Today: no release scheduled";
  const chip = `${relChip} · ${earnChip}${notRead}`;
  if (!releases) {
    return { state: earn.length ? "ok" : "none_today", releases: "No release scheduled today on the desk's calendar.", earnings, missing, timesNote: null, timesDetail: null, chip };
  }
  return { state: "ok", releases, earnings, missing, timesNote, timesDetail, chip };
}
