// shared/outlookWindowRecord.ts
//
// The Outlook tab's week-by-week record (owner's review of 2026-12-20, R-O4: "record week by week how close each
// window came: which levels were reached, on which day"). Rules only; the store is server/outlookWindowRecord.ts.
//
// What is saved: once a week, at the first read of a regular session from 9:35 AM ET on, each window's priced range
// (its low and high, one standard deviation from option prices, and the expiry it runs to) and the nearest levels the
// picture draws, each with its set.
// How it is graded, from Schwab's settled daily bars only (a bar counts once it was read 20 minutes or more after
// that session's close):
//   - a range, when its expiry's close and every session since the save have settled: where the close landed, inside or outside, and how many points
//     from the nearer edge; with the highest and lowest prices of the sessions between and their days
//   - a level, when the last session in its life has settled: the week's last, or the last expiry it was worked out
//     from when that comes first (the option map's own expiry, max pain's, the collar's roll). "Reached" when the save
//     day's close or a later session got to it; "not graded" when only the save day's high or low did (a daily bar
//     cannot say whether that came before the save); "not reached" when nothing did, which the bars prove. A level at
//     the price when saved, or of a set or expiry not known, is "not graded". The reason is stored as a short code.
// What is shown: counts with their n, never a rate. Weeks overlap (a range saved this week and one saved next week
// can run to the same expiry), so the rows are not independent, and the line says so.
import { addDays, dayOfWeek, etClock, etDate, isRegularSessionOpen, isTradingDay, nextTradingDay, sessionCloseMs, weekLastTradingDay } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { boardOutlookLevels, outlookChart, outlookLevelInputs, outlookWindows, rankLevels, type BoardLine, type ExpiryRow, type OutlookLevelIn } from "./outlook";
import { visibleLevelName } from "./outlookCompact";
import { levelCalcWord } from "./levelPlainName";

/** One expiry's max pain under its stored label, which the saved rows are keyed on (shared/outlook.ts outlookLevelInputs). */
const STORED_PAIN = /^max pain, .+ expiry$/;
import { OUTLOOK_LEVEL_SETS, basedLevels, levelSetOf } from "./outlookFace";

/** Minutes after midnight ET from which a session's first read is saved (five minutes after the open). */
export const SAVE_FROM_MIN = 9 * 60 + 35;
/** A daily bar counts once it was read this long after its session's close. */
export const SETTLE_MARGIN_MS = 20 * 60_000;
/** Weeks listed in the Details, newest first. */
export const WEEKS_LISTED = 6;
export const NO_WEEKS = "not read: no weeks recorded yet";

export interface DayBar { date: string; high: number; low: number; close: number }
export type LevelOutcome = "reached" | "not reached" | "not graded";
export interface WeekSave { week: string; day: string; savedMs: number; spot: number }
export interface WindowSave { week: string; from: string; to: string; expiry: string; lo: number; hi: number }
export interface WindowGrade { close: number; high: number | null; highDay: string | null; low: number | null; lowDay: string | null }
/** A saved level in the one weekly record's row shape (tab, set, levelName, value, savedMs, reached day, outcome). */
export interface LevelSave { week: string; name: string; set: string; value: number; side: "above" | "below" | "at"; /** The date the level belongs to (max pain's expiry, the collar's roll); null when it has none. */ expiry: string | null }
/** `why`: a short code, only for "not graded" (WHY has the sentences). */
export interface LevelGrade { outcome: LevelOutcome; reachedDay: string | null; why?: WhyCode }

// ── what one save holds ─────────────────────────────────────────────────────────────────────────────────────────────
export interface AuditJson { spot?: number; stale?: boolean; chainStale?: boolean; chainLastSession?: boolean; audit?: { expiries?: ExpiryRow[] } }
export interface BoardJson {
  tickers?: Array<{ symbol: string; price: number | null; quoteState: string; levels?: BoardLine[] }>;
  cases?: { symbol: string; levelsWithoutOptions?: BoardLine[]; optionsState?: string; optionsReason?: string | null; optionsExpiry?: string | null } | null;
}

/** What one save holds, from the tab's two reads. Pure given its inputs (tested without a database). */
export function weekRowsFrom(audit: AuditJson, board: BoardJson, nowMs: number, collar: readonly OutlookLevelIn[] = []): { spot: number; windows: Array<{ from: string; to: string; expiry: string; lo: number; hi: number }>; levels: Array<{ name: string; set: string; value: number; side: "above" | "below" | "at"; expiry: string | null }> } | null {
  // A chain held from an earlier read, or a quote that is not current, is not this session's read.
  if (audit.stale || audit.chainStale || audit.chainLastSession) return null;
  const SYMBOL = "$SPX";
  const spx = board.tickers?.find((t) => t.symbol === SYMBOL);
  const spot = spx && spx.quoteState === "ok" && spx.price != null ? spx.price : null;
  const expiries = audit.audit?.expiries ?? [];
  if (spot == null || !(spot > 0) || !expiries.length) return null;
  const today = etDate(nowMs);
  const cases = board.cases && board.cases.symbol === SYMBOL ? board.cases : null;
  const fromBoard = boardOutlookLevels({ all: spx!.levels, withoutOptions: cases?.levelsWithoutOptions ?? null, optionsState: cases?.optionsState ?? null, optionsReason: cases?.optionsReason ?? null, optionsExpiry: cases?.optionsExpiry ?? null });
  const ranked = rankLevels(outlookLevelInputs(fromBoard.levels, expiries, today, collar), spot);
  const chart = outlookChart(today, spot, expiries, ranked, []);
  const seen = new Set<string>();
  const windows = outlookWindows(today, expiries, [], spot).filter((w) => w.range && !seen.has(w.range.expiry) && !!seen.add(w.range.expiry))
    .map((w) => ({ from: w.from, to: w.to, expiry: w.range!.expiry, lo: w.range!.lo, hi: w.range!.hi }));
  const levels = basedLevels(chart?.levels ?? []).kept.map((l) => ({ name: STORED_PAIN.test(l.short) ? l.short : visibleLevelName(l.short), set: OUTLOOK_LEVEL_SETS[levelSetOf(l.source)!].name, value: l.price, side: l.side, expiry: l.untilIso ?? null }));
  if (!windows.length && !levels.length) return null;
  return { spot, windows, levels };
}

/** Minutes after midnight ET until which a save waits for the board's option map (10:30 AM): after it the week is saved without option levels. */
export const MAP_WAIT_UNTIL_MIN = 10 * 60 + 30;
/**
 * Whether the board is ready to be saved. Early in the session its option map can still be the last session's: a save
 * then would store no option level for the whole week, so the save waits for the map until MAP_WAIT_UNTIL_MIN.
 */
export function boardReadyToSave(board: BoardJson, nowMs: number): boolean {
  const cases = board.cases && board.cases.symbol === "$SPX" ? board.cases : null;
  return cases?.optionsState === "ok" || etClock(nowMs).minutes >= MAP_WAIT_UNTIL_MIN;
}

/** Minutes after midnight ET until which a due save stands aside for a flow engine's pass (11:00 AM): after it the save goes ahead, so a busy morning cannot lose the week. On a half day the session still has two hours left then. */
export const ASIDE_UNTIL_MIN = 11 * 60;
/** Whether a due save should wait because a flow engine is in a pass. */
export const standsAside = (enginesBusy: boolean, nowMs: number): boolean => enginesBusy && etClock(nowMs).minutes < ASIDE_UNTIL_MIN;
/** The time between two looks while a save is due. */
export const LOOK_EVERY_MS = 5 * 60_000;
/** After a look that met a pass: an uneven delay. Five minutes is a whole number of the whale scan's 30 seconds, so every look could land inside a pass. */
export const LOOK_AFTER_BUSY_MS = 37_000;
export const nextLookMs = (outcome: string): number => (outcome === "engines busy" ? LOOK_AFTER_BUSY_MS : LOOK_EVERY_MS);

/** The Monday of a date's week (ISO date in, ISO date out). */
export function weekOf(day: string): string {
  const dow = dayOfWeek(day); // 0 Sunday
  return addDays(day, dow === 0 ? -6 : 1 - dow);
}

/** True when a read now is the one to save: the regular session is open, it is 9:35 AM ET or later, and this week has no save. */
export function saveDue(nowMs: number, savedWeeks: ReadonlySet<string> | readonly string[]): boolean {
  if (!isRegularSessionOpen(nowMs)) return false;
  if (etClock(nowMs).minutes < SAVE_FROM_MIN) return false;
  const has = (w: string) => (Array.isArray(savedWeeks) ? savedWeeks.includes(w) : (savedWeeks as ReadonlySet<string>).has(w));
  return !has(weekOf(etDate(nowMs)));
}

/** The bars whose sessions had settled when they were read. */
export function settledBars(bars: readonly DayBar[], readAtMs: number): DayBar[] {
  return bars.filter((b) => {
    const close = sessionCloseMs(b.date);
    return close != null && readAtMs >= close + SETTLE_MARGIN_MS && [b.high, b.low, b.close].every((x) => Number.isFinite(x)) && b.high >= b.low;
  }).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * A range's grade from settled bars; null until the expiry's close AND every trading day after the save day up to it
 * are among them. A stored grade is final, so one missing day would leave a wrong high or low for good.
 */
export function gradeWindow(w: Pick<WindowSave, "expiry">, saveDay: string, settled: readonly DayBar[]): WindowGrade | null {
  const end = settled.find((b) => b.date === w.expiry);
  if (!end) return null;
  const between: DayBar[] = [];
  for (let d = nextTradingDay(saveDay); d <= w.expiry; d = nextTradingDay(d)) {
    const b = settled.find((x) => x.date === d);
    if (!b) return null;
    between.push(b);
  }
  const hi = between.reduce<DayBar | null>((m, b) => (!m || b.high > m.high ? b : m), null);
  const lo = between.reduce<DayBar | null>((m, b) => (!m || b.low < m.low ? b : m), null);
  return { close: end.close, high: hi?.high ?? null, highDay: hi?.date ?? null, low: lo?.low ?? null, lowDay: lo?.date ?? null };
}

/** The sessions a level is graded on: after the save day, through the week's last trading day or the level's own expiry when that comes first. */
export function levelSessions(saveDay: string, expiry: string | null = null): string[] {
  const last = weekLastTradingDay(saveDay);
  const out: string[] = [];
  if (!last) return out;
  for (let d = nextTradingDay(saveDay); d <= last && (!expiry || d <= expiry); d = nextTradingDay(d)) out.push(d);
  return out;
}

/** The sets whose levels stand only as long as the options they were worked out from: a row of these without its expiry cannot be graded. */
const EXPIRING_SETS: readonly string[] = [OUTLOOK_LEVEL_SETS.options.name, OUTLOOK_LEVEL_SETS.oi.name, OUTLOOK_LEVEL_SETS.collar.name];
const KNOWN_SETS: readonly string[] = Object.values(OUTLOOK_LEVEL_SETS).map((x) => x.name);
/** Why a level is not graded: the short code the store keeps, and the sentence the reader sees. */
export type WhyCode = "save-day-touch" | "at-price" | "no-set" | "no-expiry" | "expired";
export const WHY: Record<WhyCode, (side: LevelSave["side"]) => string> = {
  "save-day-touch": (side) => `the save day's ${side === "below" ? "low" : "high"} got to it, and that may have been before the save`,
  "at-price": () => "at the price when saved",
  "no-set": () => "its set is not known",
  "no-expiry": () => "its expiry was not saved",
  expired: () => "it had expired before the save",
};
export const whyText = (code: string, side: LevelSave["side"]): string => (Object.hasOwn(WHY, code) ? WHY[code as WhyCode](side) : "reason not known");

/**
 * A level's grade; null until the save day and every session it is graded on have settled. A stored grade is final.
 *   - "reached": the save day's CLOSE (which comes after the save) is at or beyond the level, on its side; or a later
 *     session in the level's life got to it. A session's range runs from the session before's close, so a level gapped
 *     over is reached on the day of the gap. The day stored is the first one the bars prove.
 *   - else the save day's high (a level above) or low (a level below) decides. If it got to the level: "not graded",
 *     because the touch may have come before the save. If it never did, and no later session did: "not reached", which
 *     the bars prove.
 *   - A level's life ends with the last expiry it was worked out from, capped at the week's end. For a same-day option
 *     map that is the save day, so no later session is asked.
 *   - A level whose set or expiry is not known, or at the price when saved, is "not graded" with the reason.
 */
export function gradeLevel(l: Pick<LevelSave, "value" | "side" | "set"> & { expiry?: string | null }, saveDay: string, settled: readonly DayBar[]): LevelGrade | null {
  const none = (why: WhyCode): LevelGrade => ({ outcome: "not graded", reachedDay: null, why });
  const expiry = l.expiry ?? null;
  const days = levelSessions(saveDay, expiry);
  const saveBar = settled.find((b) => b.date === saveDay);
  const bars = days.map((d) => settled.find((b) => b.date === d));
  if (!saveBar || bars.some((b) => !b)) return null;
  if (!KNOWN_SETS.includes(l.set)) return none("no-set");
  if (EXPIRING_SETS.includes(l.set) && !expiry) return none("no-expiry");
  if (expiry && expiry < saveDay) return none("expired");
  if (l.side === "at") return none("at-price");
  if (l.side === "above" ? saveBar.close >= l.value : saveBar.close <= l.value) return { outcome: "reached", reachedDay: saveDay };
  let prev = saveBar.close;
  for (const b of bars as DayBar[]) {
    if (Math.min(b.low, prev) <= l.value && l.value <= Math.max(b.high, prev)) return { outcome: "reached", reachedDay: b.date };
    prev = b.close;
  }
  if (l.side === "above" ? saveBar.high >= l.value : saveBar.low <= l.value) return none("save-day-touch");
  return { outcome: "not reached", reachedDay: null };
}

export interface LevelCount { low: number; high: number; n: number; leftOut: number }
/**
 * How many settled levels were reached, as two counts the truth must lie between: `low` is what the bars prove; `high`
 * adds the levels only the save day's high or low got to, which may have been reached after the save. `n` is every
 * level those bars could answer for. A level they cannot (at the price when saved, its set or expiry not known, expired
 * before the save) is left out of `n` and counted apart; one still waiting for its bars is in neither.
 */
export function levelCount(levels: ReadonlyArray<{ grade: LevelGrade | null }>): LevelCount {
  const c: LevelCount = { low: 0, high: 0, n: 0, leftOut: 0 };
  for (const { grade } of levels) {
    if (!grade) continue;
    if (grade.outcome === "reached") { c.low++; c.high++; c.n++; }
    else if (grade.outcome === "not reached") c.n++;
    else if (grade.why === "save-day-touch") { c.high++; c.n++; }
    else c.leftOut++;
  }
  return c;
}
/** "between 1 and 3 of 4 reached (n=4)"; one number when both counts agree. */
export function levelCountText(c: LevelCount): string {
  const main = !c.n ? "none settled yet (n=0)" : `${c.low === c.high ? c.low : `between ${c.low} and ${c.high}`} of ${c.n} reached (n=${c.n})`;
  return `${main}${c.leftOut ? `; ${c.leftOut} left out (at the price when saved, its set or expiry not known, or expired before the save)` : ""}`;
}

/** How close the close came: inside the range and how far from the nearer edge, or outside and how far past it. */
export function closeness(w: Pick<WindowSave, "lo" | "hi">, close: number): { inside: boolean; points: number } {
  const inside = close >= w.lo && close <= w.hi;
  return { inside, points: Math.round(inside ? Math.min(close - w.lo, w.hi - close) : close < w.lo ? w.lo - close : close - w.hi) };
}

export interface WeekRecord {
  save: WeekSave;
  windows: Array<WindowSave & { grade: WindowGrade | null }>;
  levels: Array<LevelSave & { grade: LevelGrade | null }>;
}
export interface OutlookRecordView {
  state: "ok" | "off";
  /** Why nothing is recorded here (the sample edition saves nothing); null when recording. */
  reason: string | null;
  weeks: number;
  /** The short record, counts with n; NO_WEEKS when nothing is saved. */
  header: string;
  /** One line per week, newest first, at most WEEKS_LISTED. */
  lines: string[];
  rule: string;
}

const px = (n: number) => Math.round(n).toLocaleString("en-US");
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Tue, Dec 15, 2026". */
export const dayName = (iso: string) => `${DOW[dayOfWeek(iso)]}, ${fullDate(iso)}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const RECORD_RULE =
  "Saved once a week at the first read of a regular session from 9:35 AM ET. A range is graded on its expiry's settled close. A level is reached when the save day's close, or a later session, got to it (a level gapped over between two sessions counts that day). If only the save day's high or low got to it, it is not graded: its touch may have come before the save. If neither did, it is not reached. A level is followed no further than the last expiry it was worked out from and that week's last session; for levels worked out from the save day's own options, no later session is asked. The number reached is given between two counts: the low one is what the bars prove, the high one adds the levels not graded because of a save-day touch. Levels at the price when saved, whose set or expiry is not known, or that had expired before the save, are left out and counted apart. The save waits for the option map until 10:30 AM ET. A one-standard-deviation range holds about two closes in three when option prices are fair. Weeks overlap, so rows are not independent. Counts only.";

/** A saved level's name as it is printed, with its expiry as a full date: "expiry max pain (Dec 14, 2026)". */
export const recordLevelName = (l: Pick<LevelSave, "name" | "expiry">): string => (STORED_PAIN.test(l.name) ? `${levelCalcWord("max-pain-expiry")} (${l.expiry ? fullDate(l.expiry) : l.name.slice("max pain, ".length, -" expiry".length)})` : l.name.replace(/^pin level$/, levelCalcWord("pin-near-price")));

/** One week as one line. */
export function weekLine(w: WeekRecord): string {
  const ranges = w.windows.map((r) => {
    const head = `range to ${fullDate(r.expiry)} ${px(r.lo)} to ${px(r.hi)}`;
    if (!r.grade) return `${head}: not graded yet`;
    const c = closeness(r, r.grade.close);
    const path = r.grade.high != null && r.grade.low != null && r.grade.highDay && r.grade.lowDay ? `; high ${px(r.grade.high)} on ${dayName(r.grade.highDay)}, low ${px(r.grade.low)} on ${dayName(r.grade.lowDay)}` : "";
    return `${head}: close ${px(r.grade.close)}, ${c.inside ? `inside, ${plural(c.points, "point", "points")} from the nearer edge` : `outside by ${plural(c.points, "point", "points")}`}${path}`;
  });
  const reached = w.levels.filter((l) => l.grade?.outcome === "reached").map((l) => `${recordLevelName(l)} ${px(l.value)} on ${dayName(l.grade!.reachedDay!)}`);
  const missed = w.levels.filter((l) => l.grade?.outcome === "not reached").map((l) => `${recordLevelName(l)} ${px(l.value)}`);
  const open = w.levels.filter((l) => !l.grade).length;
  const skipped = w.levels.filter((l) => l.grade?.outcome === "not graded").map((l) => `${recordLevelName(l)} ${px(l.value)}${l.grade!.why ? ` (${whyText(l.grade!.why, l.side)})` : ""}`);
  const levels = [
    reached.length ? `Reached: ${reached.join("; ")}.` : null,
    missed.length ? `Not reached: ${missed.join("; ")}.` : null,
    open ? `${plural(open, "level", "levels")} not graded yet.` : null,
    skipped.length ? `Not graded: ${skipped.join("; ")}.` : null,
  ].filter(Boolean).join(" ");
  return `Week of ${fullDate(w.save.week)} (saved ${dayName(w.save.day)}, SPX ${px(w.save.spot)}): ${ranges.length ? ranges.join(". ") : "no range saved"}. ${levels || "No level saved."}`;
}

/** The record as the card's Details shows it. */
export function outlookRecordView(weeks: readonly WeekRecord[], off: string | null = null): OutlookRecordView {
  if (!weeks.length) return { state: off ? "off" : "ok", reason: off, weeks: 0, header: off ? `${NO_WEEKS} (${off})` : NO_WEEKS, lines: [], rule: RECORD_RULE };
  const sorted = [...weeks].sort((a, b) => (a.save.week < b.save.week ? 1 : -1));
  const gradedW = sorted.flatMap((w) => w.windows.filter((r) => r.grade).map((r) => closeness(r, r.grade!.close)));
  const header = [
    `${plural(sorted.length, "week", "weeks")} saved (n=${sorted.length}).`,
    gradedW.length ? `Ranges: the close landed inside ${gradedW.filter((c) => c.inside).length} of ${gradedW.length} graded (n=${gradedW.length}).` : "Ranges: none graded yet (n=0).",
    `Levels: ${levelCountText(levelCount(sorted.flatMap((w) => w.levels)))}.`,
  ].join(" ");
  return { state: "ok", reason: null, weeks: sorted.length, header, lines: sorted.slice(0, WEEKS_LISTED).map(weekLine), rule: RECORD_RULE };
}

/** True for a date the exchange trades on (re-exported for the store's checks). */
export const tradingDay = (d: string) => isTradingDay(d);
