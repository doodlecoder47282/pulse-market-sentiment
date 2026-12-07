// SNIPR: the short list at the top of the Signals card. A strict filter, never a relabel (owner,
// 2026-12-07: SNIPR must be the highest quality output the desk has).
//
// The gate, in full:
//   - A level is SNIPR only when it is inside the move options are priced for: |level - price| <= move,
//     where the move is the price of the at-the-money call and put together (the map's range.straddle).
//     Exactly at the edge counts as inside.
//     That price is taken from where the index is now, so it is the move priced for the REST of today, and
//     it is about 0.8 of one typical move: about 2 sessions in 5 move further (SNIPR_MOVE_NOTE).
//   - AND the option data must be current. When it is the last session's copy, or a held copy after a failed
//     refresh, NOTHING is SNIPR (state "not_current"): the levels are still listed, unranked, and the line
//     says so plainly, with the time of the last good option data (New York time, full date).
//   - When the priced move was not read, NOTHING is SNIPR. The levels are still listed, unranked, and the
//     line says why.
// Pure. Descriptive only: a level is a tendency in a model, and no line here says what to do.

import { MODEL_LEVEL_WORDS } from "./modelLevelWords";
import { distancePhrase, pointsText, INDEX_SIZED_PRICE } from "./signalHeadline";
import { etTime } from "./etTime";

export type SniprKind = "ceiling" | "turning point" | "floor";

export interface SniprCandidate {
  kind: SniprKind;
  price: number | null | undefined;
  /** True when the strongest pin stands in for a missing ceiling or floor: it is then named as the pin. */
  isPin?: boolean;
}

export interface SniprLevel {
  kind: SniprKind;
  /** The name to draw: the kind, or "pin level" when the pin stands in. */
  name: string;
  price: number;
  /** Level minus price, in points (signed). */
  distancePoints: number;
  /** Distance as a percent of the price, unsigned, two decimals. */
  distancePct: number;
  side: "above" | "below" | "at";
  /** "7 points below the price". */
  distance: string;
  /** The line under the name: the distance, then what the level tends to do (or why it is not SNIPR). */
  note: string;
}

export type SniprState = "ok" | "none_in_range" | "no_range" | "not_current" | "not_read";

export interface SniprInput {
  price: number | null | undefined;
  levels: readonly SniprCandidate[];
  /** Today's priced move in points (the at-the-money call and put together); null when it was not read. */
  move: number | null | undefined;
  /** True when the option data behind the levels is from the current session. */
  current: boolean;
  /** Why it is not current. Defaults to the last session's copy. */
  staleKind?: "last_session" | "held";
  /** When the option data was last read well (epoch milliseconds). Said in the line when the data is not current. */
  asOfMs?: number | null;
}

export interface SniprResult {
  /** The levels that pass the gate, highest price first. */
  shown: SniprLevel[];
  /** Read, and outside the priced move. */
  outOfRange: SniprLevel[];
  /** Read, but not judged: no priced move, or option data that is not current. Never drawn as SNIPR. */
  unranked: SniprLevel[];
  line: string;
  /** In view under the line when a priced move is cited: how often price ends outside it. Empty otherwise. */
  limit: string;
  /** What the priced move is and how often a session ends past it (one tap away). */
  detail: string;
  state: SniprState;
  current: boolean;
  price: number | null;
  move: number | null;
}

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

// The level words are the Models chart's own sentences (shared/modelLevelWords.ts, also behind the
// tap-to-define sheet in shared/levelGlossary.ts), cut to the clause that says what price tends to do.
const clause = (means: string, n: number): string => {
  const s = (means.split(". ")[n] ?? "").split(";")[0].replace(/\.$/, "").trim();
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : "";
};
export const SNIPR_WORDS: Record<SniprKind | "pin", string> = {
  ceiling: clause(MODEL_LEVEL_WORDS.callWall.means, 1) || "rallies tend to stall here",
  floor: clause(MODEL_LEVEL_WORDS.putWall.means, 1) || "drops tend to slow here",
  "turning point": "swings tend to change size across it",
  pin: clause(MODEL_LEVEL_WORDS.dominantMag.means, 1) || "price is often drawn toward it",
};

export const SNIPR_OUTSIDE_NOTE = "outside the priced move";
/** What the priced move is, and its limit. The count matches the tap-to-define sheet (shared/levelGlossary.ts). */
export const SNIPR_MOVE_NOTE = "The priced move is what the at-the-money call and put for today cost together, measured from the current price, so late in the day it covers only the time left. Price ends the session outside that move about 2 times in 5.";
/** The limit of the priced move, in view on the card. A property of the pricing, not a count of past sessions. */
export const SNIPR_LIMIT = "Priced, not a forecast: price ends the session outside that move about 2 times in 5.";

const FULL_DATE = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric" });
/** "4:54 PM ET on Friday, December 4, 2026"; empty for a missing or bad time. */
export function lastGoodText(ms: number | null | undefined): string {
  const t = etTime(ms);
  return t && fin(ms) ? `${t} ET on ${FULL_DATE.format(new Date(ms))}` : "";
}

/** The priced move as drawn in the line: whole points for an index, to the cent for a stock. */
export function moveText(move: number, price: number): string {
  if (price >= INDEX_SIZED_PRICE) return Math.round(move).toLocaleString("en-US");
  return (Math.round(move * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function snipr(m: SniprInput): SniprResult {
  const price = fin(m.price) && m.price > 0 ? m.price : null;
  const move = fin(m.move) && m.move > 0 ? m.move : null;
  const current = m.current === true;
  const base = { shown: [] as SniprLevel[], outOfRange: [] as SniprLevel[], unranked: [] as SniprLevel[], current, price, move, limit: "", detail: SNIPR_MOVE_NOTE };
  const read = price == null ? [] : m.levels.filter((l): l is SniprCandidate & { price: number } => fin(l.price));
  if (price == null || read.length === 0) {
    return { ...base, state: "not_read", line: "No level was read. SNIPR has nothing to rank." };
  }

  const px: number = price;
  const build = (l: SniprCandidate & { price: number }, tail: string): SniprLevel => {
    const distance = distancePhrase(l.price, px);
    const at = pointsText(l.price - px, px) == null;
    return {
      kind: l.kind,
      name: l.isPin && l.kind !== "turning point" ? "pin level" : l.kind,
      price: l.price,
      distancePoints: l.price - px,
      distancePct: Math.round((Math.abs(l.price - px) / px) * 10000) / 100,
      side: at ? "at" : l.price > px ? "above" : "below",
      distance,
      note: tail ? `${distance} · ${tail}` : distance,
    };
  };
  const words = (l: SniprCandidate): string => SNIPR_WORDS[l.isPin && l.kind !== "turning point" ? "pin" : l.kind];
  const byPrice = (a: SniprLevel, b: SniprLevel) => b.price - a.price;

  // Not current: a strict gate. Nothing is SNIPR, whatever the distance.
  if (!current) {
    const lastGood = lastGoodText(m.asOfMs);
    return {
      ...base,
      unranked: read.map((l) => build(l, "")).sort(byPrice),
      state: "not_current",
      line: `${m.staleKind === "held"
        ? "Option data is not current: the last refresh failed."
        : "Option data is not current: it is from the last session."} SNIPR ranks nothing on it. ${
        lastGood ? `Last good data: ${lastGood}.` : "The time of the last good data was not recorded."} The levels below are from that read, unranked.`,
    };
  }
  if (move == null) {
    return {
      ...base,
      unranked: read.map((l) => build(l, "")).sort(byPrice),
      state: "no_range",
      line: "The move options price for the rest of today could not be read. SNIPR ranks nothing without it. The full ladder is below.",
    };
  }

  const mv: number = move;
  const shown = read.filter((l) => Math.abs(l.price - px) <= mv).map((l) => build(l, words(l))).sort(byPrice);
  const outOfRange = read.filter((l) => Math.abs(l.price - px) > mv).map((l) => build(l, SNIPR_OUTSIDE_NOTE)).sort(byPrice);
  const whose = `the move options price for the rest of today (±${moveText(mv, px)})`;
  const line = shown.length === 0 ? `No level is inside ${whose}`
    : `${shown.length} ${shown.length === 1 ? "level" : "levels"} inside ${whose}`;
  return { ...base, shown, outOfRange, state: shown.length === 0 ? "none_in_range" : "ok", line, limit: SNIPR_LIMIT };
}

/** Two mapped levels this close are one price (the map merges within half a point too). */
const SAME = 0.5;

/**
 * The label on the row that opens the full ladder. With a priced move it counts the mapped levels outside
 * it (the candidates SNIPR left out and the ladder's own rungs, one per price): "Out of range · 13 more
 * levels". Without one, nothing can be called out of range, so it counts what the ladder holds.
 */
export function sniprMoreTitle(r: SniprResult, ladderPrices: readonly (number | null | undefined)[]): string {
  const distinct = (xs: number[]): number => {
    const kept: number[] = [];
    for (const x of xs) if (!kept.some((k) => Math.abs(k - x) < SAME)) kept.push(x);
    return kept.length;
  };
  const ladder = ladderPrices.filter(fin);
  if (r.price == null || r.move == null || r.state === "not_current") {
    const n = distinct([...r.unranked.map((l) => l.price), ...ladder]);
    return n > 0 ? `Full ladder · ${n} ${n === 1 ? "level" : "levels"}` : "Full ladder";
  }
  const price = r.price, move = r.move;
  const n = distinct([...r.outOfRange.map((l) => l.price), ...ladder.filter((p) => Math.abs(p - price) > move)]);
  return n > 0 ? `Out of range · ${n} more ${n === 1 ? "level" : "levels"}` : "Full ladder";
}

export interface SniprGauge {
  /** Where the price sits between the floor (0) and the ceiling (100). */
  pct: number;
  /** The same in words, for a screen reader. */
  label: string;
}

/**
 * The gauge beside the rows. Null unless the price, a floor and a ceiling above it were all read: with either
 * end unknown (a pin standing in for it counts as unknown, the caller passes null) no gauge is drawn.
 */
export function sniprGauge(price: number | null | undefined, floor: number | null | undefined, ceiling: number | null | undefined): SniprGauge | null {
  if (!fin(price) || !fin(floor) || !fin(ceiling) || price <= 0 || ceiling <= floor) return null;
  const pct = Math.min(100, Math.max(0, ((price - floor) / (ceiling - floor)) * 100));
  const up = pointsText(price - floor, price), down = pointsText(ceiling - price, price);
  const label = price > ceiling ? "Price is above the ceiling"
    : price < floor ? "Price is below the floor"
    : `Price is ${up == null ? "at the floor" : `${up} above the floor`} and ${down == null ? "at the ceiling" : `${down} below the ceiling`}`;
  return { pct: Math.round(pct * 10) / 10, label };
}
