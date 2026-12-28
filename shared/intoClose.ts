// "Into the close": where the pull is in the last hour of the session (owner, 2026-12-07, 3:42 to 3:53 PM ET:
// "We need to see the magnet and where MOC will close at so pin").
//
// What the card shows, and what it never does:
//   - The magnet: today's expiry's pin level (the map's landmarks.pin, shared/odteMap.ts): the strike within
//     1.5% of the price where the modelled dealer hedging calms moves the most. Its distance from the price,
//     and whether it is inside the move options still price for the time left.
//   - The priced band: the price plus and minus what the at-the-money call and put for today cost together
//     (the map's range.straddle, the number SNIPR uses). Late in the day that is the move priced for the
//     time left. It is implied by prices, not counted (PRICED_MOVE_LIMIT).
//   - It never says where the close is. Nobody knows the closing price; the card says so.
//   - No rate is printed until the desk's own record holds INTO_CLOSE_MIN_SESSIONS sessions.
//
// The record: one row a session, saved INTO_CLOSE_SAVE_MINUTES before the close (3:30 PM ET on a full day,
// 12:30 PM on an early close) with the magnet, the price and the priced move; after the close the row gets
// the session's close. Pure, no I/O. Descriptive only: no line here says what to do.

import { etDate, holidayName, isTradingDay, isWeekend, nextTradingDay, sessionCloseMs, type IsoDate } from "./exchangeCalendar";
import { etTime } from "./etTime";
import { PRICED_MOVE_LIMIT } from "./levelGlossary";
import { levelCalcName, levelCalcTag, levelCalcWord, levelCalcShort } from "./levelPlainName";
import { AT_LEVEL_FRACTION, levelText, pointsText } from "./signalHeadline";

export const INTO_CLOSE_RULES = 1;
/** The card appears this many minutes before the close: 3:00 PM ET on a full day, 12:00 PM on an early close. */
export const INTO_CLOSE_SHOW_MINUTES = 60;
/** The row is saved this many minutes before the close, or in the ten minutes after that if the first try fails. */
export const INTO_CLOSE_SAVE_MINUTES = 30;
export const INTO_CLOSE_SAVE_WINDOW_MINUTES = 10;
/** No rate is printed on fewer sessions than this. */
export const INTO_CLOSE_MIN_SESSIONS = 30;
/** "Closed near the magnet": within this fraction of the price (0.1%, the Signals headline's "at a level"). */
export const INTO_CLOSE_NEAR_FRACTION = AT_LEVEL_FRACTION;
/**
 * The level's name, from the one table (shared/levelPlainName.ts "pin-near-price"): "Close magnet" on the Signals card,
 * on the Models opening re-read and here (R-X1, R-S2; the owner's word, December 20, 2026). Under this card's own title,
 * where the poster line has little room, the table's short form stands: "Into the close", "Magnet". PIN is the word
 * inside a sentence.
 */
const PIN_NAME = levelCalcName("pin-near-price"), PIN = levelCalcWord("pin-near-price");
const SHORT_NAME = levelCalcShort("pin-near-price"), SHORT = SHORT_NAME.toLowerCase();
export const CLOSE_MAGNET_NAME = levelCalcTag("pin-near-price");
/** What a magnet is, said where the card has no count to give yet (the glossary's CLOSE MAGNET, in short). */
export const MAGNET_IS = `A ${PIN} is the strike in today's expiry where the modelled dealer hedging calms moves the most, among strikes within 1.5% of the price.`;
/**
 * What a magnet is, on the card's face in every state (owner review, December 20, 2026, R-S1: "the card should say what
 * the magnet is"). MAGNET_IS in ten words; the whole sentence, the count and the caveat are in the Details and the tap.
 */
export const MAGNET_SHORT = `${SHORT_NAME}: today's strike where modelled dealer hedging calms moves most.`;
/**
 * Whether the magnet is worked out the way the desk's other levels are (owner review, December 20, 2026, R-S8: "do we
 * define it with the correct calculations that we use to get our levels"). It is: the magnet is the map's pin level,
 * from the same per-strike figures as the ceiling and floor (shared/odteMap.ts), and one of the four levels the second
 * calculation covers (shared/odteLevelCheck.ts). `check` is that comparison for the read on screen; after the close the
 * magnet on the card is the saved one, so no comparison of a live read is claimed for it.
 */
export function magnetSourceLine(check: { state: "match" | "differs"; contracts: number } | null | undefined, live: boolean): string {
  const same = `The ${PIN} comes from the same calculation as the ceiling and floor on the Today card, strike by strike.`;
  if (!live) return `${same} While the session is open, a second, separate calculation is compared with it on each read.`;
  if (!check) return `${same} The second calculation that checks these levels did not run on this read.`;
  return check.state === "match"
    ? `${same} A second, separate calculation of this read agrees (${check.contracts.toLocaleString("en-US")} contracts).`
    : `${same} A second, separate calculation of this read does not agree; the Today card's Details say which level differs.`;
}
/** Said on the card wherever a magnet or a band is shown. */
export const INTO_CLOSE_CAVEAT = `Nobody knows the closing price. The ${PIN} is a tendency in a model and the band is what option prices imply; neither is a forecast.`;

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const LONG = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
/** "2026-12-07" as "Monday, December 7, 2026". */
export function longDate(day: IsoDate): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  return m ? LONG.format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))) : day;
}

export type ClosePhase = "no_session" | "before" | "live" | "closed";

export interface CloseClock {
  phase: ClosePhase;
  day: IsoDate;
  /** Epoch ms; null on a day with no session. */
  showFromMs: number | null;
  saveAtMs: number | null;
  closeMs: number | null;
  /** Whole minutes to the close while the session is open; null otherwise. */
  minutesLeft: number | null;
}

/** Which state the card is in, from the session calendar alone (full days, early closes, holidays, weekends). */
export function closeClock(nowMs: number): CloseClock {
  const day = etDate(nowMs);
  const closeMs = isTradingDay(day) ? sessionCloseMs(day) : null;
  if (closeMs == null) return { phase: "no_session", day, showFromMs: null, saveAtMs: null, closeMs: null, minutesLeft: null };
  const showFromMs = closeMs - INTO_CLOSE_SHOW_MINUTES * 60_000, saveAtMs = closeMs - INTO_CLOSE_SAVE_MINUTES * 60_000;
  const phase: ClosePhase = nowMs < showFromMs ? "before" : nowMs < closeMs ? "live" : "closed";
  return { phase, day, showFromMs, saveAtMs, closeMs, minutesLeft: phase === "live" ? Math.max(0, Math.ceil((closeMs - nowMs) / 60_000)) : null };
}

/** True in the ten minutes from the save time: the one window in which today's row may be written. */
export function intoCloseSaveDue(nowMs: number): boolean {
  const c = closeClock(nowMs);
  return c.saveAtMs != null && nowMs >= c.saveAtMs && nowMs < c.saveAtMs + INTO_CLOSE_SAVE_WINDOW_MINUTES * 60_000;
}

export interface IntoCloseRow {
  day: IsoDate;
  savedMs: number;
  /** The index when the row was saved. */
  price: number;
  /** Today's pin level then; null when the map named none. */
  pin: number | null;
  /** The move options priced for the time left then; null when it was not read. */
  move: number | null;
  /** The session's close; null until graded, or when it could not be graded. */
  close: number | null;
  /** When grading was settled (epoch ms). Set with no close: the session's close was never found in the bars, so the row is given up on, not waiting. */
  gradedMs?: number | null;
}

/** The row to save from a map read now, or why none is saved. A row is saved even with no magnet, so the record can count those sessions. */
export function intoCloseRowFrom(m: { price: number | null | undefined; pin: number | null | undefined; move: number | null | undefined; current: boolean; expiry?: string | null }, nowMs: number): { row: IntoCloseRow | null; why: string } {
  if (!intoCloseSaveDue(nowMs)) return { row: null, why: "outside the save window" };
  if (!m.current) return { row: null, why: "the option data is not current" };
  const day = etDate(nowMs);
  if (m.expiry != null && m.expiry !== day) return { row: null, why: "the nearest expiry is not today's" };
  if (!fin(m.price) || m.price <= 0) return { row: null, why: "no price" };
  return { row: { day, savedMs: nowMs, price: m.price, pin: fin(m.pin) && m.pin > 0 ? m.pin : null, move: fin(m.move) && m.move > 0 ? m.move : null, close: null }, why: "saved" };
}

/** The session's close from its 5-minute bars: the close of the bar that starts in the last five minutes. Null when the bars stop short. */
export function closeFromBars(bars: ReadonlyArray<{ t: number; close: number }>, day: IsoDate): number | null {
  const closeMs = isTradingDay(day) ? sessionCloseMs(day) : null;
  if (closeMs == null) return null;
  const last = bars.filter((b) => b.t * 1000 >= closeMs - 5 * 60_000 && b.t * 1000 < closeMs && fin(b.close) && b.close > 0).sort((a, b) => a.t - b.t).pop();
  return last ? last.close : null;
}

export interface IntoCloseRecord {
  /** Graded sessions that had a magnet inside the priced move when saved: the only ones a rate is counted on. */
  sessions: number;
  /** Of those, the close was within INTO_CLOSE_NEAR_FRACTION of the magnet. */
  near: number;
  /** Of those, the close was nearer the magnet than the price was when saved. */
  nearer: number;
  /** Graded sessions with no magnet inside the priced move (none named, outside it, or no move read). */
  noMagnet: number;
  /** Saved, not graded yet. */
  waiting: number;
  /** Saved, then given up on: no close was found in the index's bars before the row grew too old. Never counted. */
  ungraded: number;
  first: IsoDate | null;
  last: IsoDate | null;
  line: string;
}

const inMove = (r: IntoCloseRow) => r.pin != null && r.move != null && Math.abs(r.pin - r.price) <= r.move;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The record line. Counts only; a rate (X of Y) is printed only from INTO_CLOSE_MIN_SESSIONS sessions. */
export function intoCloseRecord(rows: readonly IntoCloseRow[]): IntoCloseRecord {
  const graded = rows.filter((r) => fin(r.close) && r.close > 0);
  const counted = graded.filter(inMove).sort((a, b) => a.day.localeCompare(b.day));
  const near = counted.filter((r) => Math.abs((r.close as number) - (r.pin as number)) <= r.price * INTO_CLOSE_NEAR_FRACTION).length;
  const nearer = counted.filter((r) => Math.abs((r.close as number) - (r.pin as number)) < Math.abs(r.price - (r.pin as number))).length;
  const ungraded = rows.filter((r) => !(fin(r.close) && r.close > 0) && fin(r.gradedMs)).length;
  const noMagnet = graded.length - counted.length, waiting = rows.length - graded.length - ungraded;
  const n = counted.length, first = n ? counted[0].day : null, last = n ? counted[n - 1].day : null;
  const scope = `sessions with a ${PIN} inside the priced move when the row was saved, ${INTO_CLOSE_SAVE_MINUTES} minutes before the close`;
  const others = `${noMagnet ? ` ${plural(noMagnet, "more session", "more sessions")} had no ${PIN} inside the priced move.` : ""}${waiting ? ` ${plural(waiting, "session is", "sessions are")} saved and not graded yet.` : ""}${ungraded ? ` ${plural(ungraded, "session", "sessions")} could not be graded: no close was found in the index's 5-minute bars.` : ""}`;
  let line: string;
  if (n === 0) line = `Record: 0 sessions so far. No rate until there are ${INTO_CLOSE_MIN_SESSIONS}.${others}`;
  else if (n < INTO_CLOSE_MIN_SESSIONS) line = `Record: ${plural(n, "session", "sessions")} so far. No rate until there are ${INTO_CLOSE_MIN_SESSIONS}.${others}`;
  else line = `Record: closed within ${(INTO_CLOSE_NEAR_FRACTION * 100).toFixed(1)}% of the ${PIN} in ${near} of ${n} sessions, and nearer the ${PIN} than the price was ${INTO_CLOSE_SAVE_MINUTES} minutes before the close in ${nearer} of ${n}. Counted on ${scope}, ${longDate(first as string)} to ${longDate(last as string)}.${others}`;
  return { sessions: n, near, nearer, noMagnet, waiting, ungraded, first, last, line };
}

export type IntoCloseState = "no_session" | "before" | "live" | "live_not_current" | "closed";

export interface IntoCloseInput {
  nowMs: number;
  /** The map's price, pin level and priced move (range.straddle). */
  price: number | null | undefined;
  pin: number | null | undefined;
  move: number | null | undefined;
  /** True when the option data is this session's and not a held copy. */
  current: boolean;
  /** Why it is not current, in a few words ("the last refresh failed"); used only when `current` is false. */
  staleWhy?: string | null;
  /** "3:12 PM ET on Monday, December 7, 2026": when the option data was last read well. */
  lastGood?: string | null;
  /** Today's saved row, when the desk has one. */
  today?: IntoCloseRow | null;
  /** The most recent graded row from an earlier session, for the quiet line before the card appears. */
  previous?: IntoCloseRow | null;
  record?: IntoCloseRecord | null;
}

export interface IntoCloseRead {
  state: IntoCloseState;
  /** "card" from the show time to the end of the day on a session day; "line" otherwise (one quiet sentence). */
  show: "card" | "line";
  /** Beside the tag: "18 minutes to the close · 3:42 PM ET". */
  clock: string;
  /** Poster words: "MAGNET", "NO MAGNET IN RANGE", "CLOSED", "DATA NOT CURRENT". */
  headline: string;
  /** The poster number beside the headline (the magnet, or the close); "" when there is none. */
  number: string;
  /** True when the poster number is the magnet, so its name is the tap target for the definition. */
  numberIsMagnet: boolean;
  /** Under the headline: "4 points under the price · inside the move still priced". */
  sub: string;
  /** "Options price 7,188 to 7,212 for the close"; "" when the move was not read. */
  band: string;
  /** The two ends of the band as drawn ("7,188", "7,212"); "" when there is no band. */
  bandLow: string;
  bandHigh: string;
  bandNote: string;
  /** What a magnet is, in one short line; on the face of every card state ("" on the quiet line). */
  what: string;
  /** The one-line read. */
  read: string;
  /** PRICED_MOVE_LIMIT when a band is cited; "" otherwise. */
  limit: string;
  caveat: string;
  record: string;
  inside: boolean | null;
}

/** "4 points under the price", "at the price". */
function underOver(level: number, price: number): string {
  const t = pointsText(level - price, price);
  return t == null ? "at the price" : `${t} ${level > price ? "over" : "under"} the price`;
}
const away = (a: number, b: number, price: number): string => { const t = pointsText(a - b, price); return t == null ? "at it" : `${t} away`; };

/** What the previous session's row says, for the quiet line: "Last session (Friday, December 4, 2026): closed 7,196; the magnet 30 minutes before was 7,200, 4 points away." */
function previousLine(r: IntoCloseRow | null | undefined): string {
  if (!r || !fin(r.close)) return "";
  const c = levelText(r.close, r.price);
  return r.pin == null
    ? ` Last session (${longDate(r.day)}): closed ${c}; no ${PIN} was named at ${etTime(r.savedMs)} ET.`
    : ` Last session (${longDate(r.day)}): closed ${c}; the ${PIN} at ${etTime(r.savedMs)} ET was ${levelText(r.pin, r.price)}, ${away(r.close, r.pin, r.price)}.`;
}

/**
 * When the pin level on the card was read: the map's time while the session is live, the saved row's after the close; null
 * when the card names none. After the close the number is the one saved 30 minutes before it, so it can differ from the
 * live map's on another tab, and the chip's tap says when it was read (R-S2).
 */
export function pinReadAt(r: Pick<IntoCloseRead, "state" | "numberIsMagnet">, mapAtMs: number | null, today: IntoCloseRow | null | undefined): number | null {
  if (r.state === "live") return r.numberIsMagnet ? mapAtMs : null;
  return r.state === "closed" && today?.pin != null ? today.savedMs : null;
}

export function intoClose(i: IntoCloseInput): IntoCloseRead {
  const c = closeClock(i.nowMs);
  const record = (i.record ?? intoCloseRecord([])).line;
  const none = { clock: "", headline: "", number: "", numberIsMagnet: false, sub: "", what: "", band: "", bandLow: "", bandHigh: "", bandNote: "", limit: "", caveat: "", record, inside: null as boolean | null };

  if (c.phase === "no_session") {
    const why = holidayName(c.day) ? `a market holiday (${holidayName(c.day)})` : isWeekend(c.day) ? "a weekend" : "a day with no session";
    const next = nextTradingDay(c.day), nextClose = sessionCloseMs(next);
    const at = nextClose == null ? "" : ` at ${etTime(nextClose - INTO_CLOSE_SHOW_MINUTES * 60_000)} Eastern`;
    return { ...none, state: "no_session", show: "line", read: `Into the close: no session today, ${longDate(c.day)} is ${why}. The read starts${at} on ${longDate(next)}.${previousLine(i.previous)}` };
  }
  if (c.phase === "before") {
    return { ...none, state: "before", show: "line", read: `Into the close: the ${PIN} and the priced band appear at ${etTime(c.showFromMs)} Eastern, ${INTO_CLOSE_SHOW_MINUTES} minutes before today's ${etTime(c.closeMs)} close.${previousLine(i.previous)}` };
  }

  // From here every state is a card, and every card says what a magnet is.
  none.what = MAGNET_SHORT;
  const price = fin(i.price) && i.price > 0 ? i.price : null;
  const pin = fin(i.pin) && i.pin > 0 ? i.pin : null;
  const move = fin(i.move) && i.move > 0 ? i.move : null;

  if (c.phase === "closed") {
    const t = i.today ?? null;
    const clock = `closed at ${etTime(c.closeMs)} ET · ${longDate(c.day)}`;
    if (t && fin(t.close)) {
      const closeText = levelText(t.close, t.price);
      const savedAt = `${etTime(t.savedMs)} ET`;
      if (t.pin == null) {
        return { ...none, state: "closed", show: "card", clock, headline: "Closed", number: closeText, sub: `no ${SHORT} named at ${savedAt}`, caveat: "", read: `Closed ${closeText}. No ${PIN} was named at ${savedAt}, when the price was ${levelText(t.price, t.price)}.` };
      }
      const pinText = levelText(t.pin, t.price);
      const was = t.move == null ? "" : inMove(t) ? ` It was inside the move then priced (about ${pointsText(t.move, t.price) ?? "0 points"}).` : ` It was outside the move then priced (about ${pointsText(t.move, t.price) ?? "0 points"}).`;
      return { ...none, state: "closed", show: "card", clock, headline: "Closed", number: closeText, sub: `${SHORT} ${pinText} at ${savedAt} · close ${away(t.close, t.pin, t.price)}`, read: `Closed ${closeText}. ${PIN_NAME} at ${savedAt} was ${pinText}; the close was ${away(t.close, t.pin, t.price)}.`, bandNote: `The ${PIN} is the one saved at ${savedAt}, when the price was ${levelText(t.price, t.price)}.${was}`, inside: t.move == null ? null : inMove(t) };
    }
    if (t) {
      return { ...none, state: "closed", show: "card", clock, headline: "Closed", number: "", read: `The session has closed. The close is not saved yet; ${t.pin == null ? `no ${PIN} was named at ${etTime(t.savedMs)} ET` : `the ${PIN} at ${etTime(t.savedMs)} ET was ${levelText(t.pin, t.price)}`}.` };
    }
    return { ...none, state: "closed", show: "card", clock, headline: "Closed", number: "", read: `The session has closed. No row was saved ${INTO_CLOSE_SAVE_MINUTES} minutes before the close today, so this session is not in the record${price != null && pin != null ? `. The last option map names ${levelText(pin, price)} as the ${PIN}, with the last price at ${levelText(price, price)}` : ""}.` };
  }

  // Live: from the show time to the close.
  const left = c.minutesLeft ?? 0;
  const clock = `${left} ${left === 1 ? "minute" : "minutes"} to the close · ${etTime(i.nowMs)} ET`;
  if (!i.current || price == null) {
    const why = !i.current ? (i.staleWhy || "it is not this session's") : "the price was not read";
    return { ...none, state: "live_not_current", show: "card", clock, headline: "Data not current", read: `Option data is not current: ${why}. No ${PIN} and no band are named on it.${i.lastGood ? ` Last good data: ${i.lastGood}.` : ""}` };
  }

  const bandLow = move == null ? "" : levelText(price - move, price), bandHigh = move == null ? "" : levelText(price + move, price);
  const band = move == null ? "" : `Options price ${bandLow} to ${bandHigh} for the close`;
  const moveText = move == null ? "" : pointsText(move, price) ?? "under a point";
  const bandNote = move == null
    ? "The move options price for the time left was not read, so no band is drawn."
    : `About ${moveText} either way from ${levelText(price, price)}: what the at-the-money call and put for today cost together, so it covers only the time left.`;
  const limit = move == null ? "" : PRICED_MOVE_LIMIT;
  // What is true now, and nothing uncounted: what a magnet is, and how far the desk's own count has got. From
  // INTO_CLOSE_MIN_SESSIONS sessions the counted rate, with its n, takes the place of the count.
  const rec = i.record ?? null, counted = rec?.sessions ?? 0;
  const tendency = `${MAGNET_IS} ${counted >= INTO_CLOSE_MIN_SESSIONS && rec
    ? `This desk's count: the close ended within ${(INTO_CLOSE_NEAR_FRACTION * 100).toFixed(1)}% of the ${PIN} in ${rec.near} of ${counted} sessions.`
    : `This desk is counting how often the close ends near it: ${plural(counted, "session", "sessions")} so far.`}`;

  if (pin == null) {
    return { ...none, state: "live", show: "card", clock, headline: `No ${SHORT} in range`, sub: `no ${PIN} within 1.5% of the price`, band, bandLow, bandHigh, bandNote, limit, caveat: INTO_CLOSE_CAVEAT, inside: false, read: `No ${PIN} inside the move still priced: today's expiry names no ${PIN} within 1.5% of the price.` };
  }
  const pinText = levelText(pin, price), where = underOver(pin, price);
  if (move == null) {
    return { ...none, state: "live", show: "card", clock, headline: SHORT_NAME, number: pinText, numberIsMagnet: true, sub: where, band, bandLow, bandHigh, bandNote, limit, caveat: INTO_CLOSE_CAVEAT, inside: null, read: `${PIN_NAME} ${pinText}, ${where}. The move options price for the time left was not read, so the card cannot say whether it is in reach.` };
  }
  if (Math.abs(pin - price) <= move) {
    return { ...none, state: "live", show: "card", clock, headline: SHORT_NAME, number: pinText, numberIsMagnet: true, sub: `${where} · inside the move still priced`, band, bandLow, bandHigh, bandNote, limit, caveat: INTO_CLOSE_CAVEAT, inside: true, read: `${PIN_NAME} ${pinText}, ${where}. Inside the move still priced. ${tendency}` };
  }
  return { ...none, state: "live", show: "card", clock, headline: `No ${SHORT} in range`, number: pinText, numberIsMagnet: true, sub: `nearest · ${where}`, band, bandLow, bandHigh, bandNote, limit, caveat: INTO_CLOSE_CAVEAT, inside: false, read: `No ${PIN} inside the move still priced. The nearest, ${pinText}, is ${where}; options price about ${moveText} by the close.` };
}

/**
 * Every string the card draws with its Details closed, in order (client/src/components/IntoCloseCard.tsx draws exactly
 * these): the tag, the clock, the headline, the number, the line under it or the read's first sentence, the band, the
 * magnet line, the state chip and the Details toggle. One list, so the 40-word budget is tested over every state here
 * and not found out by the clock in CI.
 */
export function intoCloseFace(r: IntoCloseRead, chip: string | null = null, read: string = r.read, setChip: string | null = null): string[] {
  if (r.show !== "card") return [];
  const first = /^.+?\.(?=\s+[A-Z]|$)/.exec(read.trim());
  // After the close the headline and the clock already say the session has closed, and the chip says what is missing:
  // the read's sentence is in the Details only, so the card stays short above the Today card.
  const line = r.sub || (r.state === "closed" ? "" : first ? first[0] : read);
  return ["Into the close", r.clock, r.headline, r.number, line, r.band, r.what, setChip ?? "", chip ?? "", "Details"].filter((x) => x.length > 0);
}
