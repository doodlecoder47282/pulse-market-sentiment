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
  /** Said when releases on the line have no clock time: how many, and the calendar's own note about it. */
  timesNote: string | null;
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
  const empty = { releases: null, earnings: null, missing: null, timesNote: null };
  if (opts.loading) return { state: "loading", ...empty };
  if (opts.failed || !week || !Array.isArray(week.days)) return { state: "unavailable", ...empty, releases: "Today's calendar: not read just now." };
  const bad = (week.sources ?? []).filter((s) => s.state === "failed" || s.state === "partial").map((s) => `${s.name}${s.state === "partial" ? " (in part)" : ""}`);
  const missing = bad.length ? `Not read: ${bad.join(", ")}. A release from there would be missing from this line.` : null;
  const day = week.days.find((d) => d.iso === todayIso);
  if (!day) return { state: "no_day", releases: "No calendar for today: the calendar covers Monday to Friday of this week.", earnings: null, missing, timesNote: null };

  const earn = day.events.filter((e) => e.kind === "EARN");
  // An estimate (a date worked out by cadence rule) is dropped when the calendar has the real release of the
  // same name that day: seen 2026-12-01, "ISM Manufacturing PMI (date is an estimate)" beside the real row.
  const norm = (e: CalendarEvent) => nameOf(e).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const all = day.events.filter((e) => e.kind !== "EARN");
  const real = all.filter((e) => !e.estimated).map(norm);
  const econ = all.filter((e) => !e.estimated || !real.some((r) => r === norm(e) || r.includes(norm(e)) || norm(e).includes(r)));
  let releases: string | null = null;
  let timesNote: string | null = null;
  if (econ.length) {
    // What is kept when the list must be cut: releases with a clock time before those without (seen
    // 2026-12-01: four untimed rows, two of them bill auctions, filled the line and pushed the timed ones out),
    // then the calendar's own importance, then the time. Shown in time order, untimed ones last.
    const timed = (e: CalendarEvent) => (clockOf(e) ? 0 : 1);
    const kept = [...econ].sort((a, b) => timed(a) - timed(b) || rank[a.importance] - rank[b.importance] || a.when - b.when).slice(0, CALENDAR_MAX_RELEASES)
      .sort((a, b) => timed(a) - timed(b) || a.when - b.when);
    const item = (e: CalendarEvent) => {
      const t = clockOf(e);
      const out = e.when * 1000 <= nowMs && t ? ", already out" : "";
      return `${t ? `${t} ` : ""}${nameOf(e)}${e.estimated ? " (date is an estimate)" : ""}${out}`;
    };
    const more = econ.length - kept.length;
    releases = `Scheduled today (ET): ${kept.map(item).join("; ")}${more > 0 ? `; and ${more} more on the Models tab` : ""}.`;
    const untimed = econ.filter((e) => !clockOf(e)).length;
    if (untimed > 0) {
      const src = (week.sources ?? []).map((x) => x.note).filter((n): n is string => !!n && /clock time/.test(n))[0];
      timesNote = `${untimed} of today's ${econ.length} releases came with no clock time from the calendar${src ? `. Nasdaq's calendar: ${src}` : ""}.`;
    }
  }
  let earnings: string | null = null;
  if (earn.length) {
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
  }
  if (!releases) {
    return { state: earn.length ? "ok" : "none_today", releases: "No release scheduled today on the desk's calendar.", earnings, missing, timesNote: null };
  }
  return { state: "ok", releases, earnings, missing, timesNote };
}
