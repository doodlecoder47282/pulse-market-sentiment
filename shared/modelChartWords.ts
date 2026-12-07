// shared/modelChartWords.ts
//
// The words on the Models path chart and beside it (owner, 2026-12-07). Pure, so each sentence is tested.
// Voice (owner's choice the same day): short declarative lines, the number early, active verbs, and every
// hedge that keeps a line true said once ("priced", "not a forecast", "tends to"). Labels and one-line
// reads are sharp; explanations are plain full sentences. Never an instruction to trade.

import { modelLevelTag } from "./modelLevelWords";

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
/** A price the way the chart prints it: whole points with a comma at 1,000 and over, two decimals under. */
export const chartPrice = (n: number): string => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));
/** A distance in points: whole points at 10 and over, one decimal under. */
export const chartPoints = (n: number): string => (Math.abs(n) >= 10 ? Math.round(Math.abs(n)).toLocaleString("en-US") : Math.abs(n).toFixed(1));

export type PathKind = "bull" | "base" | "bear";
export type MoveSource = "0dte-straddle" | "implied-atm" | "vix-scaled" | "fixed-fallback";
export type MoveHorizon = "daily" | "weekly" | "monthly" | "quarterly";

/** The name drawn at a path's end. A base path that ends outside the bull and bear ends is a path to a level: the magnet path. */
export function pathName(kind: PathKind, baseOutside = false): string {
  return kind === "bull" ? "BULL PATH" : kind === "bear" ? "BEAR PATH" : baseOutside ? "MAGNET PATH" : "BASE PATH";
}

/** How each path is drawn, in words, so the three can be told apart without colour. */
export const PATH_STYLE_WORDS: Record<PathKind, string> = {
  bull: "solid line, triangle pointing up",
  base: "long dashes, diamond",
  bear: "dots, triangle pointing down",
};

/** "priced move" when option prices set its size; otherwise what it really is. */
export function moveName(source: MoveSource | null | undefined): string {
  return source === "vix-scaled" ? "estimated move" : source === "fixed-fallback" ? "assumed move" : "priced move";
}

/** "the session's" / "this week's" ...: whose move the band is. The daily view is one session, which is not always today. */
export function movePeriod(h: MoveHorizon | null | undefined): string {
  return h === "weekly" ? "this week's" : h === "monthly" ? "this month's" : h === "quarterly" ? "this quarter's" : "the session's";
}

export interface PathEndIn {
  kind: PathKind;
  target: number;
  /** The level the end point is (shared/modelChartLayout.ts pathAim), or null when it is not a level. */
  aimKind: string | null;
  baseOutside?: boolean;
  /** Points past the edge of the move band; null when the band is not known. */
  outsideBy: number | null;
  move?: number | null;
  moveSource?: MoveSource | null;
  horizon?: MoveHorizon | null;
}

/** The label at a path's end: its name and end value, the level it ends on, and how far past the move it is. */
export function pathEndLabel(i: PathEndIn): { head: string; aim: string; outside: string | null } {
  return {
    head: `${pathName(i.kind, i.baseOutside)} ${chartPrice(i.target)}`,
    aim: i.aimKind ? `to ${modelLevelTag(i.aimKind).toLowerCase()}` : "no level behind it",
    outside: i.outsideBy != null && i.outsideBy > 0.5 ? `${chartPoints(i.outsideBy)} pts past the move` : null,
  };
}

/** One legend line per path: where it runs, that the end is a level and not a forecast, and how it sits against the move. */
export function pathLegendLine(i: PathEndIn): string {
  const name = pathName(i.kind, i.baseOutside);
  const sentence = name.charAt(0) + name.slice(1).toLowerCase();
  const where = i.aimKind
    ? `${sentence} runs to the ${modelLevelTag(i.aimKind).toLowerCase()}, ${chartPrice(i.target)}.`
    : `${sentence} runs to ${chartPrice(i.target)}. No level sits behind that number: it is a set distance from the price.`;
  const mv = moveName(i.moveSource), per = movePeriod(i.horizon);
  const against = i.outsideBy == null || !fin(i.move) ? ""
    : i.outsideBy > 0.5 ? ` That is ${chartPoints(i.outsideBy)} points past ${per} ${mv} of ${chartPoints(i.move)} either way.`
    : ` Inside ${per} ${mv} of ${chartPoints(i.move)} either way.`;
  const magnet = i.kind === "base" && i.baseOutside ? " It ends outside the bull and bear ends, so the middle odds are not about this line." : "";
  return `${where}${against}${magnet}`;
}

/** The line under the three: what a path is, and what the faint part means. */
export function pathsCaption(anyOutside: boolean, source: MoveSource | null | undefined): string {
  // "A marker in the model", not "a target": a target reads as a price to aim a trade at (review, 2026-12-07).
  // The points between the start and the end are straight steps the chart draws; nothing estimates them.
  const base = "Each path is drawn from level to level. A level is a marker in the model, not a forecast. Between now and its end, a path's shape is drawn, not estimated.";
  return anyOutside ? `${base} Solid holds inside the ${moveName(source)}. Faint runs past it.` : base;
}

/** The band caption: its size and, when it is not read from same-day option prices, that it is a stand-in. */
export function moveBandCaption(move: number | null | undefined, source: MoveSource | null | undefined, horizon: MoveHorizon | null | undefined): string | null {
  if (!fin(move) || !(move > 0)) return null;
  const head = `Shaded band: ${movePeriod(horizon)} ${moveName(source)}, ${chartPoints(move)} points either way.`;
  if (source === "vix-scaled") return `${head} Option prices for it are not in, so it is a fallback from the VIX (the fear gauge).`;
  if (source === "fixed-fallback") return `${head} The VIX and option prices are both missing, so it is a fixed 1% stand-in.`;
  return head;
}

/** "5 more in the list below." */
export function moreLevelsNote(hidden: number): string | null {
  return hidden > 0 ? `${hidden} more ${hidden === 1 ? "level" : "levels"} in the list below.` : null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "2026-12-07" as "Monday, December 7, 2026"; anything else is returned as given. */
export function fullDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ""));
  if (!m) return String(iso ?? "");
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

/** Calendar days from ISO date `a` to ISO date `b` (negative when b is earlier); null when either is not a date. */
export function daysBetweenIso(a: string | null | undefined, b: string | null | undefined): number | null {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!a || !b || !re.test(a) || !re.test(b)) return null;
  const d = Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
  return Number.isFinite(d) ? d : null;
}

const gapWords = (expiry: string | null | undefined, viewEnd: string | null | undefined): { days: number; side: "before" | "after" } | null => {
  const d = daysBetweenIso(expiry, viewEnd);
  return d == null || d === 0 ? null : { days: Math.abs(d), side: d > 0 ? "before" : "after" };
};
const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/**
 * When the expiry the move is priced to is not the last date on the chart, say which is which (seen
 * 2026-12-07 on the 3-month view: the note named the expiry on February 26, 2027 while the time axis ended
 * FRI 3/19). The chart runs to the view's own date, the third Friday three months out; the move comes from
 * the listed expiry nearest that date in the option prices the desk reads, which reach 100 days ahead on the
 * 3-month view. Null when the two dates are the same or either is unknown.
 */
export function expiryGapNote(expiry: string | null | undefined, viewEnd: string | null | undefined): string | null {
  const g = gapWords(expiry, viewEnd);
  if (!g) return null;
  return `The chart runs to ${fullDate(viewEnd)}. The move is priced to ${fullDate(expiry)}, the listed expiry nearest that date in the option prices the desk reads: ${dayWord(g.days)} ${g.side} the chart's last date. It is the move to that expiry, not to the end of the chart.`;
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (iso: string): string => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? `${SHORT_MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : iso; };
/** The same fact in one short line for the chart's legend. */
export function expiryGapShort(expiry: string | null | undefined, viewEnd: string | null | undefined): string | null {
  const g = gapWords(expiry, viewEnd);
  if (!g) return null;
  return `It is priced to the ${shortDate(expiry as string)} expiry, ${dayWord(g.days)} ${g.side} the chart's last date (${shortDate(viewEnd as string)}).`;
}

export interface OddsNoteIn {
  source?: "risk-neutral-implied" | "hand-set-heuristic" | null;
  targets?: { bull: number; bear: number } | null;
  move?: { oneSigma: number; source: MoveSource; horizon?: MoveHorizon | null; expiry?: string | null; note?: string | null } | null;
  /** The server's own technical notes, kept word for word behind the tap. */
  technical?: Array<string | null | undefined>;
  /** The last date on this view's chart (ISO). When the move's expiry is a different date, the note says so. */
  viewEnd?: string | null;
}

/**
 * The note under the BULL / BASE / BEAR odds, in plain words, with every fact of the technical note kept:
 * what the odds are (what option prices imply, or a hand-set split), what each one is the odds of, where
 * the size of the move comes from, and which figures are hand-set. The technical note is returned whole.
 */
export function oddsPlainNote(i: OddsNoteIn): { lines: string[]; technical: string } {
  const lines: string[] = [];
  if (i.source === "risk-neutral-implied") {
    lines.push("These odds are what option prices imply. They are not a forecast.");
  } else {
    lines.push("These odds are a hand-set split. They are not read from option prices and not checked against results.");
    lines.push("They shift with the side of the turning point the price is on, the shape of the VIX curve and how close the ceiling and floor are.");
  }
  if (i.targets && fin(i.targets.bull) && fin(i.targets.bear)) {
    lines.push(`Bull is a close at or above ${chartPrice(i.targets.bull)}. Bear is a close at or below ${chartPrice(i.targets.bear)}. Base is anything in between.`);
  }
  if (i.source === "risk-neutral-implied") lines.push("They are read from a smooth curve fitted to the option prices for this view's expiry.");
  const m = i.move;
  if (m && fin(m.oneSigma)) {
    const size = `${chartPoints(m.oneSigma)} points either way`;
    const daily = (m.horizon ?? "daily") === "daily";
    const note = m.note ?? "";
    if (m.source === "0dte-straddle") {
      lines.push(`The two targets sit one priced move from the price: ${size}. That size is what the at-the-money call and put for this session cost together.`);
    } else if (m.source === "implied-atm") {
      lines.push(`The two targets sit one priced move from the price: ${size}. That size comes from the same option prices${m.expiry ? `, for the expiry on ${fullDate(m.expiry)}` : ""}.`);
      const gap = expiryGapNote(m.expiry, i.viewEnd);
      if (gap) lines.push(gap);
    } else if (m.source === "vix-scaled") {
      lines.push(daily
        ? `The two targets sit one estimated move from the price: ${size}. Same-day option prices are not available right now, so that size is a fallback: the VIX (the fear gauge) scaled to one day, times 0.55.`
        : `The two targets sit one estimated move from the price: ${size}. No usable option-price curve for this expiry right now, so that size is a fallback: the ${/VIX9D/.test(note) ? "9-day VIX" : "VIX"} (the fear gauge) scaled to this view's length${/0\.85/.test(note) ? ", times 0.85" : ""}.`);
      if (daily) lines.push("The 0.55 is a hand-set figure for how much of a day's move is left. It is not measured.");
      else if (/0\.85/.test(note)) lines.push("The 0.85 is a hand-set figure. It is not measured.");
    } else {
      lines.push(`The two targets sit one assumed move from the price: ${size}. The VIX and option prices are both unavailable, so that size is a fixed 1% a day${daily ? ", times 0.55" : " scaled to this view's length"}${/0\.85/.test(note) ? ", times 0.85" : ""}.`);
      if (daily || /0\.85/.test(note)) lines.push(`The ${daily ? "0.55" : "0.85"} is a hand-set figure. It is not measured.`);
    }
  }
  return { lines, technical: (i.technical ?? []).filter((s): s is string => !!s && !!s.trim()).join(" · ") };
}
