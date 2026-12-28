// The first lines of the News tab's event calendar: what is next, with its full date (owner's list N3: the calendar is
// the part of News he uses most, so it stands first). Pure: the face is built here so its words can be counted.
import { etDate } from "./exchangeCalendar";
import { CARD_WORD_BUDGET, wordCount } from "./aiContext";

export interface CalendarRowIn { id: string; title: string; when: number; whenLabel: string; importance: "HIGH" | "MED" | "LOW"; /** False when the source gives the day but not the clock time: `when` is then only a place in the order. */ timeExact?: boolean; endsAt?: number }
export interface NextEventRow { id: string; title: string; when: string }
export const NEXT_EVENTS_MAX = 5;
/** Weeks open when the tab loads; the rest are one tap away. */
export const WEEKS_OPEN = 2;
const HEAD_WORDS = 3; // "Next events" and its badge

const cut = (s: string, n: number) => { const w = s.trim().split(/\s+/); return w.length > n ? `${w.slice(0, n).join(" ")}…` : w.join(" "); };

/**
 * When a row is over. `endsAt` is set by the server where the source gives no exact time but the row still ends at a known
 * one: a Treasury auction at its customary close, earnings "before the open" at the open and "during market hours" at the
 * close. Otherwise a clock time is its own end, and a day alone is over with its New York day.
 */
type Timed = { when: number; timeExact?: boolean; endsAt?: number };
export const stillAhead = (e: Timed, nowSec: number): boolean =>
  e.endsAt != null ? e.endsAt > nowSec : e.timeExact === false ? etDate(e.when * 1000) >= etDate(nowSec * 1000) : e.when >= nowSec;

/** "in 3h" for a clock time (an auction's customary close too); "today", "tomorrow" or "in 4d" for a day alone. */
export function untilLabel(e: Timed, nowSec: number): string {
  if (!stillAhead(e, nowSec)) return "(past)";
  if (e.timeExact === false && e.endsAt !== e.when) {
    const days = Math.round((Date.parse(etDate(e.when * 1000)) - Date.parse(etDate(nowSec * 1000))) / 86_400_000);
    return days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days}d`;
  }
  const s = Math.floor(e.when - nowSec);
  return s < 3600 ? `in ${Math.floor(s / 60)}m` : s < 86400 ? `in ${Math.floor(s / 3600)}h` : `in ${Math.floor(s / 86400)}d`;
}

/** How far ahead a high-importance release pushes a medium one off the face. */
export const NEAR_DAYS = 14;

/**
 * The next releases, soonest first, as many as fit the 40-word face. High-importance ones in the next two weeks are
 * placed first, so a jobs report is never crowded off by three smaller releases before it; then medium ones in the same
 * two weeks; then whatever is next after that. Low-importance rows are in the calendar below, not here.
 */
export function nextEvents(events: readonly CalendarRowIn[], nowSec: number, max = NEXT_EVENTS_MAX): NextEventRow[] {
  const near = nowSec + NEAR_DAYS * 86_400;
  const rank = (e: CalendarRowIn) => (e.when <= near ? (e.importance === "HIGH" ? 0 : 1) : 2);
  const ahead = events.filter((e) => stillAhead(e, nowSec) && e.importance !== "LOW").sort((a, b) => rank(a) - rank(b) || a.when - b.when);
  const rows: Array<NextEventRow & { at: number }> = [];
  let words = HEAD_WORDS;
  for (const e of ahead) {
    if (rows.length >= max) break;
    const row = { id: e.id, title: cut(e.title, 7), when: e.whenLabel, at: e.when };
    const w = wordCount(`${row.title} ${row.when}`);
    if (words + w > CARD_WORD_BUDGET) break;
    words += w;
    rows.push(row);
  }
  return rows.sort((a, b) => a.at - b.at).map(({ at: _at, ...r }) => r);
}
