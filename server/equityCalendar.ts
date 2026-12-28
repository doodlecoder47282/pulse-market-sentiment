import { etEpochMs } from "./etTime";
import { holidayName, isCovered, isEarlyClose } from "../shared/exchangeCalendar";
import { EQUITY_CALENDAR_VERSION, EQUITY_COVERAGE_FROM, EQUITY_COVERAGE_THROUGH, type EquitySchedule } from "../shared/equityCalendar";

/**
 * Reviewed published COMMON core cash-equity schedule, not live exchange status. The holidays and early closes are
 * the desk's one table (shared/exchangeCalendar.ts), for the years NYSE has published there; this file held a second
 * copy that ended on December 31, 2026. No holiday inference outside coverage, live halt feed or historical known-at
 * claim. NYSE's page and its December 2025 release were read on December 27, 2026 and agree on 2027 and 2028.
 */
export const CALENDAR_SOURCES = Object.freeze([
  "https://www.nyse.com/markets/hours-calendars",
  "https://ir.theice.com/press/news-details/2025/NYSE-Group-Announces-2026-2027-and-2028-Holiday-and-Early-Closings-Calendar/default.aspx",
]);
export const CALENDAR_REVIEWED_AT = "2026-12-27T00:00:00.000Z";
const DAY = 86400_000;
function validDate(date: string) {
  const n = Date.parse(`${date}T12:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === date;
}
export function shiftSessionDate(date: string, days: number): string {
  if (!validDate(date) || !Number.isInteger(days)) throw new Error("Invalid calendar date");
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}
export function easternDate(now: number): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York",
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  return ["year", "month", "day"].map(k => parts.find(p => p.type === k)!.value).join("-");
}
export function equityDay(date: string) {
  const base = { date, open: null as number | null, close: null as number | null,
    minutes: null as number | null, holiday: null as string | null };
  if (!validDate(date) || !isCovered(date)) return { ...base, kind: "unknown" as const };
  const holiday = holidayName(date);
  if (holiday) return { ...base, kind: "holiday" as const, holiday };
  if ([0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay())) return { ...base, kind: "weekend" as const };
  const early = isEarlyClose(date);
  return { ...base, kind: early ? "early_close" as const : "regular" as const,
    open: etEpochMs(date, 9, 30), close: etEpochMs(date, early ? 13 : 16, 0), minutes: early ? 210 : 390 };
}
export function isScheduledSession(date: string): boolean {
  return equityDay(date).open !== null;
}
/** Ascending expected sessions strictly before the selected date, never backfill across unknown coverage. */
export function previousSessions(before: string, count: number): string[] | null {
  if (!validDate(before) || equityDay(before).kind === "unknown" || !Number.isInteger(count) || count < 1 || count > 60) return null;
  const found: string[] = [];
  let date = before;
  for (let n = 0; n < 110 && found.length < count; n++) {
    date = shiftSessionDate(date, -1);
    const day = equityDay(date);
    if (day.kind === "unknown") return null;
    if (day.open !== null) found.push(date);
  }
  return found.length === count ? found.reverse() : null;
}
export function referenceSessions(today: string, horizon: "swing" | "intraday"): string[] | null {
  if (equityDay(today).kind === "unknown") return null;
  if (horizon === "intraday") return previousSessions(today, 1);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = shiftSessionDate(today, -((weekday + 6) % 7) - 7);
  const dates = Array.from({ length: 5 }, (_, i) => shiftSessionDate(monday, i));
  if (dates.some(d => equityDay(d).kind === "unknown")) return null;
  return dates.filter(isScheduledSession);
}
export function scheduledSession(now: number): { label: string; schedule: EquitySchedule } {
  const date = easternDate(now), day = equityDay(date);
  const phase = day.kind === "unknown" ? "unknown" : day.open === null ? "closed"
    : now < day.open ? "before_core" : now < day.close! ? "core_window" : "after_core";
  const boundary = Math.min(etEpochMs(shiftSessionDate(date, 1), 0, 0),
    ...[day.open, day.close].filter((t): t is number => t !== null && t > now));
  const wording = phase === "unknown" ? `Schedule not known outside the published ${EQUITY_COVERAGE_FROM.slice(0, 4)} to ${EQUITY_COVERAGE_THROUGH.slice(0, 4)} calendar`
    : phase === "closed" ? `Scheduled closed: ${day.holiday ?? "weekend"}`
    : `${phase === "before_core" ? "Before" : phase === "after_core" ? "After" : "Within"} scheduled core session`
      + (day.kind === "early_close" ? " (1:00 p.m. ET early close)" : " (9:30 a.m.–4:00 p.m. ET)");
  return { label: `${wording}. Live venue status and instrument halts unverified.`,
    schedule: {
      version: EQUITY_CALENDAR_VERSION, timezone: "America/New_York",
      coverage_from: EQUITY_COVERAGE_FROM, coverage_through: EQUITY_COVERAGE_THROUGH,
      reviewed_at: CALENDAR_REVIEWED_AT, source_urls: [...CALENDAR_SOURCES],
      coverage: day.kind === "unknown" ? "unsupported" : "covered",
      session_date: date, day_type: day.kind, phase,
      open_at: day.open === null ? null : new Date(day.open).toISOString(),
      close_at: day.close === null ? null : new Date(day.close).toISOString(),
      session_minutes: day.minutes, holiday: day.holiday, next_boundary_at: new Date(boundary).toISOString(),
      live_status_verified: false, point_in_time_safe: false,
    } };
}
