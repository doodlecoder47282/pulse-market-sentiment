// shared/outlookFace.ts
//
// The Outlook tab's faces after the owner's review of 2026-12-20 (R-O1 to R-O5, R-X3), each built by a pure function
// so its word count is tested over every state and never depends on the clock or the sample:
//   - R-O1  the nearest levels say which SET each one is from and when that set was taken (a small chip per set and
//           one time), and each level's record with its n sits behind Details: counts from the stored level records
//           where one is kept, the level's stated basis where none is. A level with neither is dropped and counted.
//   - R-O2  the picture is a price chart: what shared/rangeChart.ts draws for this tab.
//   - R-O3  the full list says in one line how it relates to the picture, and marks where the price sits in it.
//   - R-O5  the windows say in one line that their ranges are implied volatility only.
// Nothing here is a forecast and no line says what the index does next.
import { CARD_WORD_BUDGET, wordCount } from "./aiContext";
import { etTimeLabel } from "./etTime";
import { etDate } from "./exchangeCalendar";
import { fullDate } from "./fullDate";
import { LEVEL_RECORD_KINDS, type LevelRecord } from "./levelRecord";
import type { OutlookChart, OutlookLevel } from "./outlook";
import { NEAREST_TITLE, nearestRow, priceNowNote, visibleLevelName, windowRow } from "./outlookCompact";
import type { OutlookWindow } from "./outlook";
import type { RangeCandle, RangeChartIn, RangeLevelIn } from "./rangeChart";

const px = (n: number) => Math.round(n).toLocaleString("en-US");

// ── R-O1: the sets ──────────────────────────────────────────────────────────────────────────────────────────────────
export type LevelSetKey = "bars" | "options" | "oi" | "collar";
/** Each set's short name (the chip) and its basis in one plain sentence (Details and the AI text). */
export const OUTLOOK_LEVEL_SETS: Record<LevelSetKey, { name: string; basis: string }> = {
  bars: { name: "past bars", basis: "a high, low, close or pivot of a finished day, week or month, from Schwab's bars (the level board)" },
  options: { name: "option map", basis: "the option map of the nearest expiry, from the Schwab chain: ceiling, floor, turning point, pin and the priced move" },
  oi: { name: "open interest", basis: "max pain of one expiry: the strike where that expiry's options pay holders least, from open interest alone" },
  collar: { name: "collar", basis: "a strike of the JPM collar on file" },
};
const SET_ORDER: LevelSetKey[] = ["options", "bars", "oi", "collar"];

/** The set a level is from, by the source the page gave it; null when the source names no set. */
export function levelSetOf(source: string | null | undefined): LevelSetKey | null {
  const s = String(source ?? "");
  if (s.startsWith("option map")) return "options";
  if (s === "level board") return "bars";
  if (s === "open interest") return "oi";
  if (s.startsWith("JPM collar")) return "collar";
  return null;
}

/** Levels kept: the ones whose set is known (so each has a record or a stated basis). The rest are counted, not shown. */
export function basedLevels<T extends { source: string }>(levels: readonly T[]): { kept: T[]; dropped: number } {
  const kept = levels.filter((l) => levelSetOf(l.source) != null);
  return { kept, dropped: levels.length - kept.length };
}

/** A time the way a chip says it: "2:15 PM ET", with the full date when it is not today. */
export function takenAt(ms: number | null | undefined, nowMs: number): string | null {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return null;
  const t = etTimeLabel(ms);
  if (!t) return null;
  const day = etDate(ms);
  return day === etDate(nowMs) ? t : `${t}, ${fullDate(day)}`;
}

export interface SetTimes { boardMs: number | null; chainMs: number | null }
/** When a set was taken: the board's levels and its option map at the board's time, max pain at the chain's; the collar is on file. */
export const setTakenMs = (set: LevelSetKey, t: SetTimes): number | null => (set === "oi" ? t.chainMs : set === "collar" ? null : t.boardMs);

// ── R-O1: the record of a level ─────────────────────────────────────────────────────────────────────────────────────
/** The board's option landmarks the morning-level record counts, by its own kind. */
const OPTION_RECORD_KIND: Record<string, string> = { wallAbove: "ceiling", magnetBelow: "floor", flip: "turning_point" };
export interface RecordSource { record: LevelRecord | null; why: string | null }
const times = (n: number) => `${n} ${n === 1 ? "time" : "times"}`;
const sessions = (n: number) => `${n} ${n === 1 ? "session" : "sessions"}`;

/**
 * One level's record in one line, counts only, each with its n: the first touch per session over the sessions read
 * (shared/levelRecord.ts for bar levels, shared/optionLevelRecord.ts for the morning's ceiling, floor and turning
 * point). A kind no record counts says so and gives the level's basis. A record that could not be read says why
 * (its set's basis is in the set's own line); it is never shown as "not reached".
 */
export function levelRecordLine(l: { name: string; set: LevelSetKey; key: string | null }, bar: RecordSource, option: RecordSource): string {
  const basis = `Basis: ${OUTLOOK_LEVEL_SETS[l.set].basis}.`;
  const counted = (r: LevelRecord, key: string, what: string): string => {
    const t = r.byLevel.find((x) => x.key === key);
    const n = sessions(r.sessions);
    if (!r.sessions) return `${l.name}: record not read: no past session read yet.`;
    if (!t || !t.touches) return `${l.name}: ${what}not reached on a first touch in ${n} read (n=${r.sessions}).`;
    const rest = [t.neither ? `${t.neither} neither` : null, t.ungraded ? `${t.ungraded} not graded` : null].filter(Boolean).join(", ");
    return `${l.name}: ${what}reached ${times(t.touches)} in ${n} read (n=${r.sessions}, first touch each session); ${t.held} closed ${r.rules.awayPts} points back first, ${t.broke} closed ${r.rules.throughPts} points through first${rest ? `, ${rest}` : ""}.`;
  };
  if (l.set === "bars" && l.key && LEVEL_RECORD_KINDS.includes(l.key)) {
    return bar.record ? counted(bar.record, l.key, "") : `${l.name}: record not read: ${bar.why ?? "the level record did not answer"}.`;
  }
  if (l.set === "options" && l.key && OPTION_RECORD_KIND[l.key]) {
    return option.record ? counted(option.record, OPTION_RECORD_KIND[l.key], "as a morning level, ") : `${l.name}: record not read: ${option.why ?? "the morning-level record did not answer"}.`;
  }
  return `${l.name}: no record kept for this kind of level. ${basis}`;
}

// ── R-O1: the nearest-levels face ───────────────────────────────────────────────────────────────────────────────────
export interface NearestIn {
  levels: Array<Pick<OutlookLevel, "side" | "price" | "source"> & { short: string; also: number }>;
  spot: number;
  times: SetTimes;
  nowMs: number;
}
export interface NearestFaceRow { name: string; more: string | null; price: string; set: LevelSetKey; side: OutlookLevel["side"] }
export interface NearestFace {
  title: string;
  /** One chip per set on the list, in a fixed order. */
  sets: Array<{ set: LevelSetKey; name: string }>;
  /** "as of 2:15 PM ET": the oldest read among the sets shown; null when none carries a time. */
  asOf: string | null;
  above: NearestFaceRow[];
  nowNotes: string[];
  below: NearestFaceRow[];
  /** Levels left off because their set is not known. */
  dropped: number;
  /** The chip that says so on the face ("2 left off"); null when none is. */
  droppedChip: string | null;
  /** Rows the last guard removed to keep the face within the budget (0 in every state the board can give). */
  trimmed: number;
  words: number;
}
const faceText = (f: Omit<NearestFace, "words">) => [f.title, ...f.sets.map((s) => s.name), f.asOf, f.droppedChip, ...f.above.flatMap((r) => [r.name, r.more, r.price]), "Price now", ...f.nowNotes.map((t) => `· ${t}`), ...f.below.flatMap((r) => [r.name, r.more, r.price])].filter(Boolean).join(" ");

/**
 * The list beside the picture: the title, a chip for each set on it, one "as of" time, the rows above the price, the
 * price, the rows below. Always within the card budget: when the full form is over it, the "+N more" counts leave the
 * rows first (they stay in Details), then the bracketed tags leave the names.
 */
export function nearestFace(i: NearestIn): NearestFace {
  const { kept, dropped } = basedLevels(i.levels);
  const row = (l: (typeof kept)[number], more: boolean, tags: boolean): NearestFaceRow => {
    const r = nearestRow(l);
    return { name: tags ? r.name : r.name.replace(/\s*\([^)]*\)/g, ""), more: more ? r.more : null, price: px(l.price), set: levelSetOf(l.source)!, side: l.side };
  };
  const present = SET_ORDER.filter((s) => kept.some((l) => levelSetOf(l.source) === s));
  const stamps = present.map((s) => setTakenMs(s, i.times)).filter((x): x is number => x != null);
  const oldest = stamps.length ? Math.min(...stamps) : null;
  const when = takenAt(oldest, i.nowMs);
  const build = (more: boolean, tags: boolean): Omit<NearestFace, "words"> => ({
    title: NEAREST_TITLE,
    sets: present.map((s) => ({ set: s, name: OUTLOOK_LEVEL_SETS[s].name })),
    asOf: when ? `as of ${when}` : null,
    above: kept.filter((l) => l.side === "above").map((l) => row(l, more, tags)),
    nowNotes: priceNowNote(kept.filter((l) => l.side === "at")).map((t) => (more ? t : t.replace(/ \+\d+ more$/, ""))),
    below: kept.filter((l) => l.side === "below").map((l) => row(l, more, tags)),
    dropped, droppedChip: dropped > 0 ? `${dropped} left off` : null, trimmed: 0,
  });
  for (const [more, tags] of [[true, true], [false, true]] as const) {
    const f = build(more, tags);
    const words = wordCount(faceText(f));
    if (words <= CARD_WORD_BUDGET) return { ...f, words };
  }
  // The last form, with a guard that cannot be passed: the at-the-price notes go, then the farthest row each way,
  // until the face is within the budget. No state the board gives reaches it (tests/quant/outlook-face.test.ts).
  const f = build(false, false);
  while (wordCount(faceText(f)) > CARD_WORD_BUDGET && (f.nowNotes.length || f.above.length || f.below.length)) {
    if (f.nowNotes.length) f.nowNotes.pop();
    else if (f.above.length >= f.below.length) { f.above.shift(); f.trimmed++; }
    else { f.below.pop(); f.trimmed++; }
  }
  return { ...f, words: wordCount(faceText(f)) };
}
/** The face as one string, as the phone scan reads it. */
export const nearestFaceText = (f: NearestFace) => faceText(f);

/** The Details lines for the sets on the list: each set's basis and the time it was taken. */
export function setLines(sets: readonly LevelSetKey[], t: SetTimes, nowMs: number, forSession: string | null): string[] {
  return sets.map((s) => {
    const when = takenAt(setTakenMs(s, t), nowMs);
    const session = s === "bars" && forSession ? ` Levels are for the ${fullDate(forSession)} session.` : "";
    return `Set "${OUTLOOK_LEVEL_SETS[s].name}": ${OUTLOOK_LEVEL_SETS[s].basis}. ${when ? `Read ${when}.` : "No read time: kept on file."}${session}`;
  });
}

// ── R-O2: what the picture draws ────────────────────────────────────────────────────────────────────────────────────
/** The band's plain words (the legend and the AI text): never "sigma", never a letter code. */
export const PRICED_RANGE_WORDS = "priced range: about two closes in three land inside it (one standard deviation, from option prices)";

/** The picture's input for shared/rangeChart.ts from the page's own numbers; null when there is nothing ahead to draw. */
/** The stored label of one expiry's max pain (shared/outlook.ts outlookLevelInputs). */
const STORED_PAIN = /^max pain, .+ expiry$/;
/** A tag's short name for the narrow picture: the plain name when its two lines hold it (26 characters), else the board's own short label ("pivot R1"); max pain keeps its expiry day. */
export function shortTagName(short: string): string {
  if (STORED_PAIN.test(short)) return visibleLevelName(short).replace(",", "");
  const plain = visibleLevelName(short);
  return plain.length <= 26 ? plain : short;
}

export function outlookRangeInput(chart: OutlookChart, spot: number, candles: readonly RangeCandle[], today: string, untilOf: (l: OutlookChart["levels"][number]) => string | null): Omit<RangeChartIn, "narrow" | "labelGap"> {
  const levels: RangeLevelIn[] = basedLevels(chart.levels).kept.map((l) => {
    const set = levelSetOf(l.source)!;
    return {
      name: visibleLevelName(l.short), shortName: shortTagName(l.short), price: l.price, tone: l.side,
      untilIso: set === "oi" ? untilOf(l) : set === "options" ? untilOf(l) ?? today : null,
      acrossPast: set === "bars",
    };
  });
  return {
    today, spot, candles: [...candles], endIso: chart.to,
    bands: chart.cone.length ? [{ key: "priced", name: PRICED_RANGE_WORDS, pts: chart.cone.map((c) => ({ iso: c.expiry, lo: spot - c.sigmaPts, hi: spot + c.sigmaPts })) }] : [],
    levels,
    events: chart.events.map((e) => ({ iso: e.date, label: e.label })),
    // Where each expiry falls in time and its weight: its share of open interest against the largest share read.
    expiries: (() => { const max = chart.expiries.reduce((m, e) => Math.max(m, e.share ?? 0), 0); return chart.expiries.map((e) => ({ iso: e.expiry, weight: e.share != null && max > 0 ? e.share / max : null })); })(),
  };
}

// ── R-O3: the full list ─────────────────────────────────────────────────────────────────────────────────────────────
/** A line that fits what is left of the card's budget: the first candidate that does, else none. */
export function fitLine(candidates: readonly string[], usedWords: number, budget: number = CARD_WORD_BUDGET): string | null {
  return candidates.find((c) => usedWords + wordCount(c) <= budget) ?? null;
}
/** How the full list relates to the picture, longest form first. */
export function levelsFaceLines(n: number): string[] {
  if (n <= 0) return [];
  return [
    `Every level the desk maps for SPX, with its set. The picture above draws the nearest; the list marks where the price sits.`,
    `Every mapped level. The picture above draws the nearest ones.`,
    `The full list behind the picture.`,
  ];
}
/** Where the price sits in the list, highest first: the row to print between the levels above and the levels below. */
export function priceRowText(spot: number, above: number, at: number, below: number): string {
  return `SPX now ${px(spot)}: ${above} above, ${at ? `${at} at the price, ` : ""}${below} below`;
}

// ── R-O5: the windows ───────────────────────────────────────────────────────────────────────────────────────────────
export const WINDOWS_IV_LINE = "Ranges are implied volatility only: what option prices allow for, not a forecast.";
export const WINDOWS_IV_SHORT = "Implied volatility only, not a forecast.";
export interface WindowFaceRow { span: string; range: string | null; by: string | null; event: string | null; more: number }
export interface WindowsFace { title: string; line: string | null; rows: WindowFaceRow[]; words: number }
const windowsText = (title: string, chip: string | null, line: string | null, rows: WindowFaceRow[]) =>
  [title, chip, line, ...rows.map((r) => [r.span, "·", r.range ?? "no implied range", r.by, r.event ? `· ${r.event}${r.more > 0 ? ` +${r.more} more` : ""}` : null].filter(Boolean).join(" ")), "Details"].filter(Boolean).join(" ");

/**
 * The windows card's face: the title, its one line, one row per window. Always within the budget: over it, the
 * "+N more" counts leave first, then the line takes its short form, then the later rows' event names leave (every
 * event stays in the window's Details line).
 */
export function windowsFace(windows: readonly OutlookWindow[], chip: string | null, title = "Windows ahead"): WindowsFace {
  const full = windows.map((w) => windowRow(w));
  const anyRange = full.some((r) => r.range);
  const attempt = (line: string | null, counts: boolean, eventsKept: number): WindowsFace => {
    const rows = full.map((r, k) => ({ ...r, more: counts ? r.more : 0, event: k < eventsKept ? r.event : null }));
    return { title, line, rows, words: wordCount(windowsText(title, chip, line, rows)) };
  };
  const long = anyRange ? WINDOWS_IV_LINE : null, short = anyRange ? WINDOWS_IV_SHORT : null;
  const tries: WindowsFace[] = [attempt(long, true, full.length), attempt(long, false, full.length), attempt(short, false, full.length)];
  for (let k = full.length - 1; k >= 0; k--) tries.push(attempt(short, false, k));
  const fit = tries.find((t) => t.words <= CARD_WORD_BUDGET);
  if (fit) return fit;
  // A guard that cannot be passed: the line goes, then the farthest windows, until the face is within the budget
  // (every window stays in the Details). No calendar the page reads reaches it.
  const last = attempt(null, false, 0);
  while (last.rows.length && wordCount(windowsText(title, chip, null, last.rows)) > CARD_WORD_BUDGET) last.rows.pop();
  return { ...last, words: wordCount(windowsText(title, chip, null, last.rows)) };
}
export const windowsFaceText = (f: WindowsFace, chip: string | null) => windowsText(f.title, chip, f.line, f.rows);
