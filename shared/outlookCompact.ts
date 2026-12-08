// The Outlook tab under the straight-alpha rule (owner, 2026-12-08: "users want a clean effortless screen with
// straight alpha"). Each card shows its read, its key numbers and levels, the read time and honest state chips; the
// full sentences move, unchanged, into the card's one closed Details and its "Copy for AI" text. These are the
// compact forms the cards show in place of a long line. Each is built from the same values as the line it stands
// for (that line is unchanged and still in the Details), and keeps the states apart: "not read", "none listed",
// "listed in part" and "reading" never fold into each other. Pure.
import type { OutlookEvent, OutlookLevel, OutlookWindow } from "./outlook";
import { outlookSentence, shortDate } from "./outlook";
import { fullDate } from "./fullDate";
import { plainLevelName } from "./plainLevelName";

const px = (n: number) => Math.round(n).toLocaleString("en-US");

/** A window's days, short: "Dec 14–20", across a month "Dec 28–Jan 3", one day "Feb 5". */
export function windowSpan(from: string, to: string): string {
  if (from === to) return shortDate(from);
  const a = shortDate(from), b = shortDate(to);
  return from.slice(0, 7) === to.slice(0, 7) ? `${a}–${Number(to.slice(8, 10))}` : `${a}–${b}`;
}

/**
 * The order a window row picks its one event by: the Fed decision, then quad witching, then CPI, the jobs report,
 * monthly option expiry and VIX expiry (the calendar's own importance, high before medium), then the date.
 * Display order only: every event stays in the window's Details line.
 */
const EVENT_RANK: Record<string, number> = { fomc: 0, quad_witching: 1, cpi: 2, nfp: 3, monthly_opex: 4, vix_exp: 5 };
export function keyEvent(events: readonly OutlookEvent[]): OutlookEvent | null {
  if (!events.length) return null;
  return [...events].sort((a, b) => (EVENT_RANK[a.type] ?? 9) - (EVENT_RANK[b.type] ?? 9) || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0];
}

/**
 * An event's name on a chip, by its calendar type: "FOMC", "CPI", "Jobs report", "Quad witching", "OPEX", "VIX expiry"
 * (the owner's examples: "Next: FOMC Dec 9 · CPI Dec 10", "Quad witching Dec 18"). The calendar's own label
 * ("FOMC Decision", "Dec Quad Witching") stays in the Details and the AI text; a type not listed keeps its label.
 */
const EVENT_SHORT: Record<string, string> = { fomc: "FOMC", cpi: "CPI", nfp: "Jobs report", quad_witching: "Quad witching", monthly_opex: "OPEX", vix_exp: "VIX expiry" };
export function shortEventName(e: Pick<OutlookEvent, "type" | "label">): string {
  return EVENT_SHORT[e.type] ?? e.label;
}

/**
 * The last weekday on or before `to` (a window ending on a Saturday or Sunday ends its trading on the Friday).
 * Calendar weekdays only; an exchange holiday is not skipped, so a range read to the day before one says "by".
 */
export function lastWeekday(to: string): string {
  const d = new Date(`${to}T12:00:00Z`);
  const dow = d.getUTCDay();
  const back = dow === 6 ? 1 : dow === 0 ? 2 : 0;
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

/**
 * One window as one row: "Dec 14–20 · 7,215–7,445 (±115) · Quad witching Dec 18 +1 more". The range is the one
 * windowLines states ("Implied range by Dec 18"), the event the window's key one with a count of the rest.
 */
export function windowRow(w: OutlookWindow): { span: string; range: string | null; by: string | null; event: string | null; more: number } {
  const k = keyEvent(w.events);
  return {
    span: windowSpan(w.from, w.to),
    range: w.range ? `${px(w.range.lo)}–${px(w.range.hi)} (±${px(w.range.sigmaPts)})` : null,
    // The range runs to the window's last expiry that has one; when that is before the window's last weekday the
    // row says so ("by Dec 24"): a phone has no hover for a tooltip.
    by: w.range && w.range.expiry < lastWeekday(w.to) ? `by ${shortDate(w.range.expiry)}` : null,
    event: k ? `${shortEventName(k)} ${shortDate(k.date)}` : null,
    more: k ? w.events.length - 1 : 0,
  };
}

/** The row as plain text, for the AI read. */
export function windowRowText(w: OutlookWindow): string {
  const r = windowRow(w);
  return [r.span, r.range ? `${r.range}${r.by ? ` ${r.by}` : ""}` : "no implied range", r.event ? `${r.event}${r.more ? ` +${r.more} more` : ""}` : null].filter(Boolean).join(" · ");
}

/**
 * The event calendar's state as one chip. Reading, not read (the request failed), listed in part (the calendar's
 * own warnings), and none listed (read, nothing scheduled ahead) are four different chips; null when events are listed.
 */
export function eventsStateChip(s: { loading: boolean; failed: boolean; events: number; warnings: number }): string | null {
  if (s.failed) return "events not read";
  if (s.loading) return "reading events";
  if (s.warnings > 0) return s.events > 0 ? "events listed in part" : "no events listed · calendar in part";
  if (s.events === 0) return "no events listed";
  return null;
}

/** The next `n` scheduled events from today, by date: the chip and the AI text read the same list. */
export function nextEvents(events: readonly OutlookEvent[], today: string, n = 2): OutlookEvent[] {
  return events.filter((e) => e.date >= today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, n);
}

/** The next scheduled events from today, as a chip: "Next: FOMC Dec 9 · CPI Dec 10". Null when none. */
export function nextEventsChip(events: readonly OutlookEvent[], today: string, n = 2): string | null {
  const ahead = nextEvents(events, today, n);
  return ahead.length ? `Next: ${ahead.map((e) => `${shortEventName(e)} ${shortDate(e.date)}`).join(" · ")}` : null;
}

/**
 * Open interest as a chip, from the chain's own state: held from a past session ("open interest held from Dec 4,
 * 2026") or not read at all ("open interest unavailable"). Null when it is live.
 */
export function oiStateChip(oi: { source?: string; sessionDate?: string | null } | null | undefined): string | null {
  if (!oi || oi.source === "live" || !oi.source) return null;
  if (oi.source === "held") return oi.sessionDate ? `open interest held from ${fullDate(oi.sessionDate)}` : "open interest held";
  if (oi.source === "none") return "open interest unavailable";
  return `open interest ${oi.source}`;
}

/** The shorter expiry read (the 60-day read failed), as a chip: "next 14 days only". Null for the full read. */
export function dteReadChip(dteRead: number | null | undefined, wanted = 60): string | null {
  return dteRead != null && dteRead < wanted ? `next ${dteRead} days only` : null;
}

/** The strike range the chain read covers, as a chip when it is not complete: max pain can sit at its edge. */
export function strikeCoverageChip(c: { complete: boolean } | null | undefined): string | null {
  return c && c.complete === false ? "strike range read in part" : null;
}

/** ISO dates in a moved line ("the 2026-06-30 roll", "ends 2027-01-27") written out in full ("Jun 30, 2026"). */
export function fullDatesIn(text: string): string {
  return text.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => fullDate(d));
}

// ── The picture's card and its nearest-levels list, as they are drawn (Outlook.tsx renders these strings) ──
export const CHART_CARD_TITLE = "Price and time";
export const NEAREST_TITLE = "Nearest levels";
/** The pivot's bracketed definition: in the Details and the AI text, not on a row or in the card's sentence. */
const PIVOT_DEFINITION = /\s*\(average of high, low and close\)/g;

/** A level's plain name as a row or the card's sentence shows it: "yesterday's pivot" without its definition. */
export function visibleLevelName(label: string): string {
  return plainLevelName(label).replace(PIVOT_DEFINITION, "");
}

/**
 * The card's sentence as drawn: the nearest mapped level each way, with the visible names. The clause for a level at
 * the price ("It is sitting on a mapped level now.") is left off: the "Price now · on ..." row says it, and the full
 * sentence (shared/outlook.ts outlookSentence, unchanged) is the card's AI read.
 */
export function visibleOutlookSentence(lines: Array<{ side: OutlookLevel["side"]; distPts: number; short: string }>): string | null {
  return outlookSentence(lines.filter((l) => l.side !== "at"), visibleLevelName);
}

/** A row of the nearest list: its name and "+2 more" when the line holds more levels within a few points. */
export function nearestRow(l: { short: string; also: number }): { name: string; more: string | null } {
  return { name: visibleLevelName(l.short), more: l.also > 0 ? `+${l.also} more` : null };
}

/** The "Price now" row's note for the levels at the price: "on turning point +6 more". */
export function priceNowNote(at: Array<{ short: string; also: number }>): string[] {
  return at.map((l) => `on ${visibleLevelName(l.short)}${l.also > 0 ? ` +${l.also} more` : ""}`);
}
