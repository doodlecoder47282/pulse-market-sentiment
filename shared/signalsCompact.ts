// The Signals tab under the straight-alpha rule (owner, 2026-12-08: "users want a clean effortless screen with
// straight alpha"). Each card shows its read, its key numbers and levels, the read time, a compact n for any rate
// and honest state chips; the full sentences move, unchanged, into the card's one closed Details and its
// "Copy for AI" text. These are the compact forms the cards show in place of a long line. Each is built from the
// same values as the sentence it stands for (the sentence itself is unchanged and still in the Details), and
// keeps the states apart: "not read", "none", "not current", "last session" and "closed" never fold into each other.
import type { SniprResult } from "./snipr";
import type { LevelCheck } from "./odteLevelCheck";
import type { MorningRow, MorningSheet } from "./morningSheet";
import type { VixLine } from "./vixLine";
import type { IntoCloseRead } from "./intoClose";

import { etTimeLabel } from "./etTime";
import { etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";

/**
 * When a card's data was read, in view (owner: every card shows its read time): "read 5:33 AM ET", with the full
 * date when it is not today in New York ("read 4:00 PM ET on Dec 7, 2026"). `verb` is "fetched" where the time is
 * when the page got the reply rather than the quote's own time. Empty when no time was given.
 */
export function readAtChip(at: number | string | null | undefined, nowMs: number = Date.now(), verb: "read" | "fetched" = "read"): string {
  // Epoch seconds (the regime read's capturedAt), epoch milliseconds or an ISO string.
  const ms = typeof at === "string" ? Date.parse(at) : at != null && at > 0 && at < 1e12 ? at * 1000 : at;
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return "";
  const t = etTimeLabel(ms);
  if (!t) return "";
  const day = etDate(ms);
  return `${verb} ${t}${day !== etDate(nowMs) ? ` on ${fullDate(day)}` : ""}`;
}

/** The same time for the AI text: "5:33 AM ET", with the full date when it is not today. */
export function readAtText(at: number | string | null | undefined, nowMs: number = Date.now()): string | null {
  const c = readAtChip(at, nowMs);
  return c ? c.replace(/^read /, "") : null;
}

const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const clock = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

/**
 * The SNIPR card's line, short. The full line (shared/snipr.ts `line`) is in the card's Details.
 *   ok            "2 levels inside the priced move (±28)"
 *   none_in_range "No level inside the priced move (±28)"
 *   not_current   "Not ranked: option data from the last session" / "Not ranked: the last refresh failed"
 *   no_range      "Not ranked: priced move not read"
 *   not_read      "No level read"
 */
export function sniprShortLine(r: Pick<SniprResult, "state" | "shown" | "move" | "price" | "line">): string {
  const mv = r.move != null && r.price != null ? (r.price >= 1000 ? n0(r.move) : (Math.round(r.move * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })) : null;
  switch (r.state) {
    case "ok": return `${r.shown.length} ${r.shown.length === 1 ? "level" : "levels"} inside the priced move${mv ? ` (±${mv})` : ""}`;
    case "none_in_range": return `No level inside the priced move${mv ? ` (±${mv})` : ""}`;
    case "not_current": return /refresh failed/.test(r.line) ? "Not ranked: the last refresh failed" : "Not ranked: option data from the last session";
    case "no_range": return "Not ranked: priced move not read";
    default: return "No level read";
  }
}

/** A signed distance in points, as a number beside a level: "+16", "−4", "0". The words are in the Details. */
export function signedPoints(level: number, price: number): string {
  const d = level - price;
  const v = price >= 1000 ? Math.round(d) : Math.round(d * 100) / 100;
  if (v === 0) return "0";
  const a = Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return v > 0 ? `+${a}` : `−${a}`;
}

/**
 * The second calculation (shared/odteLevelCheck.ts), as a chip. Three states, never folded together:
 * agreed ("cross-checked · 600 contracts"), disagreed ("levels check failed", in amber, in view, the sentence saying
 * the levels shown may be wrong in its title and the Details),
 * and not run ("not checked"). The full sentence is in the Details.
 */
export function levelCheckChip(c: LevelCheck | null | undefined): { text: string; tone: "quiet" | "warn" } {
  if (!c) return { text: "not checked", tone: "quiet" };
  if (c.state === "differs") return { text: "levels check failed", tone: "warn" };
  return { text: `cross-checked · ${c.contracts.toLocaleString("en-US")} contracts`, tone: "quiet" };
}

/** The priced move as a chip: "±28 priced by the close"; null when no move was read (the plain read says so). */
export function pricedMoveChip(move: number | null | undefined, price: number | null | undefined): string | null {
  if (move == null || !Number.isFinite(move) || move <= 0) return null;
  const mv = price != null && price < 1000 ? (Math.round(move * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) : n0(move);
  return `±${mv} priced by the close`;
}

interface RecordPartLike { measure: string; record: { sessions?: number; total?: { touches: number; held: number; broke: number; neither: number; ungraded?: number } } }

/**
 * The option-level record as one chip: today's measure only, with its n, never added to the other measure (which
 * stays in the full line in the Details). "Record: 4 reached · 1 held · 1 broke · 1 neither · 2 sessions (too few)".
 * Reading, not read and no finished session are three different chips.
 */
export function recordSummaryChip(current: RecordPartLike | null | undefined, earlier: RecordPartLike | null | undefined, loading = false, failed = false, minTouches = 20, offReason: string | null = null): string {
  if (loading) return "Record: reading";
  // The server's own reason when it keeps no record ("off in the demo edition: it keeps no map ledger"): that is
  // not "not read", so it is said as given (CI run 48025281636 drew "Record: not read" on the sample edition).
  if (!failed && !current && !earlier && offReason) return `Record: ${offReason.split(":")[0]}`;
  if (failed || (!current && !earlier)) return "Record: not read";
  const p = current && (current.record.sessions ?? 0) > 0 ? current : earlier && (earlier.record.sessions ?? 0) > 0 ? earlier : null;
  if (!p) return "Record: no finished session yet";
  const n = p.record.sessions ?? 0;
  const t = p.record.total;
  const sessions = `${n} ${n === 1 ? "session" : "sessions"}`;
  const which = p === current ? "" : " (other measure)";
  if (!t || t.touches === 0) return `Record: none reached · ${sessions}${which}`;
  // "Too few" is said of today's measure only, so it is not put on a chip that shows the other one.
  const few = p === current && (current?.record.total?.touches ?? 0) < minTouches ? " (too few)" : "";
  return `Record: ${t.touches} reached · ${t.held} held · ${t.broke} broke · ${t.neither} neither${t.ungraded ? ` · ${t.ungraded} not graded` : ""} · ${sessions}${which}${few}`;
}

/** The morning sheet's heading, short. Not taken, none kept, demo and not read are kept apart. */
export function morningHeadingChip(s: Pick<MorningSheet, "state" | "heading">, takenAtLabel?: string | null): string {
  if (s.state === "demo") return "Morning levels: not kept in the demo edition";
  if (s.state === "unavailable") return "Morning levels: not read";
  if (s.state === "not_taken") {
    if (/^No session today/.test(s.heading)) return "Morning levels: no session today";
    if (/^No morning levels were kept/.test(s.heading)) return "Morning levels: none kept today";
    return "Morning levels: taken after 9:30 AM";
  }
  return takenAtLabel ? `Morning levels · taken ${takenAtLabel}` : "Morning levels";
}

/** One morning row, short: "Ceiling 7,350 · reached 10:40 AM", "Floor 7,280 · not reached", "Turning point 7,334 · started near the price". */
export function morningRowChip(r: Pick<MorningRow, "name" | "price" | "status" | "reachedMin" | "line">): string {
  const name = r.name.charAt(0).toUpperCase() + r.name.slice(1);
  const what = r.status === "reached" && r.reachedMin != null ? `reached ${clock(r.reachedMin)}`
    : r.status === "started_at" ? "started near the price"
    : /bars were not read/.test(r.line) ? "bars not read"
    : "not reached";
  return `${name} ${n0(r.price)} · ${what}`;
}

/**
 * The VIX line (shared/vixLine.ts) short: "VIX 9.50 · 1-day band 8.98–10.02". With no VVIX: "VIX 9.50 · no 1-day
 * band". Unavailable keeps its own sentence. The states (closed, not current) are chips beside it.
 */
export function vixShortLine(l: VixLine): string {
  if (l.state === "ok" && l.vix != null && l.low != null && l.high != null) return `VIX ${l.vix.toFixed(2)} · 1-day band ${l.low.toFixed(2)}–${l.high.toFixed(2)}`;
  if (l.state === "no_range" && l.vix != null) return `VIX ${l.vix.toFixed(2)} · no 1-day band`;
  return l.sentence;
}

/**
 * The Into-the-close card's state chip, when the card's own lines leave a state unsaid (review of #351): a magnet
 * with no priced move read ("priced move not read"), a closed session whose close is not saved yet, a session not
 * in the record, and a saved row that could not be read. Null when the card's lines already say it.
 */
export function intoCloseStateChip(r: Pick<IntoCloseRead, "state" | "read" | "inside" | "number">, savedRowFailed = false): string | null {
  if (r.state === "live" && r.inside === null && r.number) return "priced move not read";
  if (r.state === "closed") {
    if (savedRowFailed) return "saved row not read";
    if (/The close is not saved yet/.test(r.read)) return "close not saved yet";
    if (/not in the record/.test(r.read)) return "not in the record";
  }
  return null;
}

/** The Into-the-close quiet line, short: "Into-close read at 3:00 PM ET"; on a day with no session, that. */
export function intoCloseLineChip(r: Pick<IntoCloseRead, "state" | "read">): string {
  if (r.state === "no_session") return "Into-close: no session today";
  const m = /appear at (\d{1,2}:\d{2} [AP]M)/.exec(r.read);
  return m ? `Into-close read at ${m[1]} ET` : "Into-close read later today";
}

/** How old a quote is, in words: "12 s old", "4 min old", "4 h old". */
export function quoteAge(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "";
  const s = Math.round(ms / 1000);
  return s < 90 ? `${s} s old` : s < 90 * 60 ? `${Math.round(s / 60)} min old` : `${Math.round(s / 3600)} h old`;
}
