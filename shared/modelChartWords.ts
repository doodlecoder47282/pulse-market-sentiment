// shared/modelChartWords.ts
//
// The words on the Models path chart and beside it (owner, 2026-12-07). Pure, so each sentence is tested.
// Voice (owner's choice the same day): short declarative lines, the number early, active verbs, and every
// hedge that keeps a line true said once ("priced", "not a forecast", "tends to"). Labels and one-line
// reads are sharp; explanations are plain full sentences. Never an instruction to trade.


import { etTime } from "./etTime";
import { shortDay } from "./modelFractal";

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
/** A price the way the chart prints it: whole points with a comma at 1,000 and over, two decimals under. */
export const chartPrice = (n: number): string => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));
/** A distance in points: whole points at 10 and over, one decimal under. */
export const chartPoints = (n: number): string => (Math.abs(n) >= 10 ? Math.round(Math.abs(n)).toLocaleString("en-US") : Math.abs(n).toFixed(1));

export type PathKind = "bull" | "base" | "bear";
export type MoveSource = "0dte-straddle" | "implied-atm" | "vix-scaled" | "fixed-fallback";
export type MoveHorizon = "daily" | "weekly" | "monthly" | "quarterly";

/** The name drawn at a path's end. (Until 2026-12-07 a base path that ended on a far level was called the magnet path; no path ends on a level now.) */
export function pathName(kind: PathKind): string {
  // Owner, Monday, December 14, 2026, 2:41 AM ET: "wording more professional": upper, base and lower path, no bull or bear.
  return kind === "bull" ? "UPPER PATH" : kind === "bear" ? "LOWER PATH" : "BASE PATH";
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

export type OddsSource = "risk-neutral-implied" | "hand-set-heuristic";

export interface PathEndIn {
  kind: PathKind;
  /** Where the path ends: the price plus one move (bull), the price (base), the price minus one move (bear). */
  target: number;
  /** The other two ends, for the base line's range. */
  bullEnd?: number | null;
  bearEnd?: number | null;
  /** One move of this view, in points; null when it is not known. */
  move?: number | null;
  moveSource?: MoveSource | null;
  horizon?: MoveHorizon | null;
  /** The odds printed for this path, in whole percent, and where they come from. */
  pct?: number | null;
  oddsSource?: OddsSource | null;
  /**
   * The expiry (ISO date) whose close option-implied odds are for, when it is not the chart's last date: said with
   * the odds ("on Wed 12/9 (the expiry those prices are for)"). Null or left out when the two are the same.
   */
  oddsDate?: string | null;
}

/**
 * What a path's end is, short enough for the phone's gutter: "top of the move" / "bottom of the move" when
 * the move is priced from options, "estimated top" / "assumed bottom" when it is a stand-in, and "drawn flat
 * at the price now" for the base path (two short lines on the chart: pathEndLabel).
 */
export function pathEndIs(kind: PathKind, source: MoveSource | null | undefined): string {
  // "Drawn flat", not "holds": the line is a drawing at today's price, not a claim that the price stays there.
  if (kind === "base") return "drawn flat at the price now";
  const edge = kind === "bull" ? "top" : "bottom";
  return source === "vix-scaled" ? `estimated ${edge}` : source === "fixed-fallback" ? `assumed ${edge}` : `${edge} of the move`;
}

/** The label at a path's end: its name and end value, and what that end is. */
export function pathEndLabel(i: PathEndIn): { head: string; aim: string; aim2: string | null } {
  // The base path's words are too long for one line of the phone's gutter, so they are always two.
  return i.kind === "base"
    ? { head: `${pathName(i.kind)} ${chartPrice(i.target)}`, aim: "drawn flat", aim2: "at the price now" }
    : { head: `${pathName(i.kind)} ${chartPrice(i.target)}`, aim: pathEndIs(i.kind, i.moveSource), aim2: null };
}

/**
 * The odds of touching a path's end at some point before the view ends. Not read from option prices: it is
 * twice the close odds (the reflection rule for a walk with no drift), a rule of thumb the server states only
 * when option prices are centred on the price. Worked from the percent printed beside it, with "about", so
 * 16% never sits beside 31% or 33%. Null when there are no close odds to double.
 */
export function touchOddsWords(closePct: number | null | undefined): string | null {
  if (!fin(closePct)) return null;
  return `touches it at some point: about ${Math.min(100, 2 * Math.round(closePct))}% (roughly twice the close odds; a rule of thumb that holds only when option prices are centred on the price)`;
}

/** What the odds beside a path are the odds of, said about the same price the path ends at. */
export function pathOddsSentence(i: PathEndIn): string {
  if (!fin(i.pct)) return "";
  const what = i.kind === "bull" ? "a close at or above it"
    : i.kind === "bear" ? "a close at or below it"
    : fin(i.bearEnd) && fin(i.bullEnd) ? `a close between ${chartPrice(i.bearEnd)} and ${chartPrice(i.bullEnd)}` : "a close between the other two ends";
  // Only option-implied odds have an expiry of their own (hand-set odds are for the chart's end).
  const on = i.oddsSource === "risk-neutral-implied" && i.oddsDate && /^\d{4}-\d{2}-\d{2}$/.test(i.oddsDate) ? ` on ${shortDay(i.oddsDate)} (the expiry those prices are for)` : "";
  return i.oddsSource === "risk-neutral-implied"
    ? ` Option prices imply ${Math.round(i.pct)}% odds of ${what}${on}. Not a forecast.`
    : ` Hand-set odds of ${what}: ${Math.round(i.pct)}%. Not read from option prices.`;
}

/** Why the move is not a priced one, in a few words; empty when it is priced. */
function moveCaveat(source: MoveSource | null | undefined): string {
  return source === "vix-scaled" ? " (a fallback from the VIX, the fear gauge, not option prices)"
    : source === "fixed-fallback" ? " (a fixed 1% stand-in: the VIX and option prices are both missing)" : "";
}

/** One legend line per path: where it ends, why there, and the odds of that same price. */
export function pathLegendLine(i: PathEndIn): string {
  const name = pathName(i.kind);
  const sentence = name.charAt(0) + name.slice(1).toLowerCase();
  const mv = moveName(i.moveSource), per = movePeriod(i.horizon);
  const where = i.kind === "base"
    ? `${sentence} is drawn flat at the price now, ${chartPrice(i.target)}.`
    : fin(i.move) && i.move > 0
      ? `${sentence} ends at ${chartPrice(i.target)}: the price ${i.kind === "bull" ? "plus" : "minus"} ${per} ${mv} of ${chartPoints(i.move)} points${moveCaveat(i.moveSource)}.`
      : `${sentence} ends at ${chartPrice(i.target)}.`;
  return `${where}${pathOddsSentence(i)}`;
}

/** The line under the three: what a path is, and that levels are not path ends. */
export function pathsCaption(source: MoveSource | null | undefined): string {
  // "A marker in the model", not "a target": a target reads as a price to aim a trade at (review, 2026-12-07).
  // The points between the start and the end are a straight line the chart draws; nothing estimates them.
  return `Each path ends at the price its odds are for: one ${moveName(source)} above the price, the price itself, one ${moveName(source)} below. Between now and its end, a path is a straight line: drawn, not estimated. A level is a marker in the model, not a forecast and not a path end.`;
}

/**
 * Said under the chart when the price line is a newer read than the price the model was built at: which is
 * which, and when each was read. Null when the two print the same.
 */
export function livePriceNote(price: number | null | undefined, modelPrice: number | null | undefined, priceAtMs?: number | null, modelAtMs?: number | null): string | null {
  if (!fin(price) || !fin(modelPrice) || chartPrice(price) === chartPrice(modelPrice)) return null;
  const at = (ms: number | null | undefined) => (fin(ms) && etTime(ms) ? ` at ${etTime(ms)} ET` : "");
  return `The price line is ${chartPrice(price)}, read${at(priceAtMs) || " after the model was built"}. The paths and the shaded band start from ${chartPrice(modelPrice)}, the price when the model was last built${at(modelAtMs)}. Distances beside the levels are from the price line.`;
}

/** "49 pts past the move": the note on a level that sits outside the move band; null inside it or when the move is not known. */
export function levelPastMove(outsideBy: number | null | undefined): string | null {
  return fin(outsideBy) && outsideBy > 0.5 ? `${chartPoints(outsideBy)} pts past the move` : null;
}

export interface ScenarioLineIn extends PathEndIn {
  spot: number;
  /** The server's touch odds for the path's end (0..1): only whether it states them is used (touchOddsWords), or the reason it does not. */
  pTouch?: number | null;
  touchWithheld?: string | null;
  /** The marked levels past this path's end, nearest first: name as drawn and price. */
  past?: Array<{ name: string; price: number }>;
}

/**
 * One scenario line under the chart: the path, where it ends, the odds of that same price and where they
 * come from, and the marked levels that sit past it. Nothing here says the price goes there.
 */
export function scenarioLine(i: ScenarioLineIn): string {
  const tag = !fin(i.pct) ? "" : i.oddsSource === "risk-neutral-implied" ? "what option prices imply, not a forecast" : "hand-set, not read from option prices";
  const pct = fin(i.pct) ? `${Math.round(i.pct)}% (${tag})` : "odds not read";
  if (i.kind === "base") {
    const range = fin(i.bearEnd) && fin(i.bullEnd) ? `between ${chartPrice(i.bearEnd)} and ${chartPrice(i.bullEnd)}` : "between the other two ends";
    return `BASE path · drawn flat at the price now, ${chartPrice(i.target)} · a close ${range}: ${pct}`;
  }
  const up = i.kind === "bull";
  const mv = moveName(i.moveSource), per = movePeriod(i.horizon);
  const end = fin(i.move) && i.move > 0
    ? `ends at ${chartPrice(i.target)}, the ${up ? "top" : "bottom"} of ${per} ${mv} (${chartPoints(i.move)} points ${up ? "above" : "below"} the price)`
    : `ends at ${chartPrice(i.target)}`;
  const touch = i.oddsSource !== "risk-neutral-implied" || !fin(i.pct) ? ""
    : fin(i.pTouch) && touchOddsWords(i.pct) ? ` · ${touchOddsWords(i.pct)}`
    : i.touchWithheld ? ` · touch odds not stated: ${i.touchWithheld}` : "";
  const past = (i.past ?? []).filter((l) => fin(l.price)).slice(0, 3)
    .map((l) => `${l.name.toLowerCase()} ${chartPrice(l.price)} (${chartPoints(Math.abs(l.price - i.target))} pts past the move)`);
  const pastText = past.length ? ` · marked levels past it: ${past.join(", ")}` : "";
  return `${up ? "UPPER" : "LOWER"} path · ${end} · a close at or ${up ? "above" : "below"} it: ${pct}${touch}${pastText}`;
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
  /** Why there are no odds (shared/viewOdds.ts): said in place of what they are. */
  why?: string | null;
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
  if (i.why) {
    lines.push(`Odds not read: ${i.why}.`);
  } else if (i.source === "risk-neutral-implied") {
    lines.push("These odds are what option prices imply. They are not a forecast.");
  } else {
    lines.push("These odds are a hand-set split. They are not read from option prices and not checked against results.");
    lines.push("They shift with the side of the turning point the price is on, the shape of the VIX curve and how close the ceiling and floor are.");
  }
  if (!i.why && i.targets && fin(i.targets.bull) && fin(i.targets.bear)) {
    lines.push(`Upper is a close at or above ${chartPrice(i.targets.bull)}. Lower is a close at or below ${chartPrice(i.targets.bear)}. Base is anything in between.`);
    lines.push("Each path on the chart ends at the price its odds are for: the upper and lower paths at those two prices, the base path at the current price.");
  }
  if (i.source === "risk-neutral-implied") lines.push("They are read from a smooth curve fitted to the option prices for this view's expiry.");
  const m = i.move;
  if (m && fin(m.oneSigma)) {
    const size = `${chartPoints(m.oneSigma)} points either way`;
    const daily = (m.horizon ?? "daily") === "daily";
    const note = m.note ?? "";
    if (m.source === "0dte-straddle") {
      lines.push(`The two ends sit one priced move from the price: ${size}. That size is what the at-the-money call and put for this session cost together.`);
    } else if (m.source === "implied-atm") {
      lines.push(`The two ends sit one priced move from the price: ${size}. That size comes from the same option prices${m.expiry ? `, for the expiry on ${fullDate(m.expiry)}` : ""}.`);
      const gap = expiryGapNote(m.expiry, i.viewEnd);
      if (gap) lines.push(gap);
    } else if (m.source === "vix-scaled") {
      lines.push(daily
        ? `The two ends sit one estimated move from the price: ${size}. Same-day option prices are not available right now, so that size is a fallback: the VIX (the fear gauge) scaled to one day, times 0.55.`
        : `The two ends sit one estimated move from the price: ${size}. No usable option-price curve for this expiry right now, so that size is a fallback: the ${/VIX9D/.test(note) ? "9-day VIX" : "VIX"} (the fear gauge) scaled to this view's length${/0\.85/.test(note) ? ", times 0.85" : ""}.`);
      if (daily) lines.push("The 0.55 is a hand-set figure for how much of a day's move is left. It is not measured.");
      else if (/0\.85/.test(note)) lines.push("The 0.85 is a hand-set figure. It is not measured.");
    } else {
      lines.push(`The two ends sit one assumed move from the price: ${size}. The VIX and option prices are both unavailable, so that size is a fixed 1% a day${daily ? ", times 0.55" : " scaled to this view's length"}${/0\.85/.test(note) ? ", times 0.85" : ""}.`);
      if (daily || /0\.85/.test(note)) lines.push(`The ${daily ? "0.55" : "0.85"} is a hand-set figure. It is not measured.`);
    }
  }
  return { lines, technical: (i.technical ?? []).filter((s): s is string => !!s && !!s.trim()).join(" · ") };
}
