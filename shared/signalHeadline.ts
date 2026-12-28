// The headline at the top of the Signals card: where the price sits against the three levels, in a few
// words, plus the one level that goes on the bar under it and how far that level is from the price.
// Pure. Positional only: it says where the price is, never what it will do, and never which side of the
// turning point is the calm one (that comes from the map's read at the price, shared/todayPlan.ts).

/** Within this fraction of the price (0.05%) the price is "sitting on" the turning point. */
import { levelCalcWord } from "./levelPlainName";
export const ON_TURNING_POINT_FRACTION = 0.0005;
/** Within this fraction of the price (0.10%) the price is "at" the ceiling or the floor. */
export const AT_LEVEL_FRACTION = 0.001;
/** From this price up, distances are said in whole points (an index); under it, to the cent (a stock). */
export const INDEX_SIZED_PRICE = 1000;

const UP = levelCalcWord("net-calming-above"), DOWN = levelCalcWord("net-calming-below"), TURN = levelCalcWord("net-zero");
export type SignalLevelName = "ceiling" | "turning point" | "floor";

export type SignalHeadlineState =
  | "on_turning_point" | "at_ceiling" | "at_floor"
  | "above_turning_point" | "below_turning_point"
  | "between" | "above_ceiling" | "below_floor" | "below_ceiling" | "above_floor"
  | "not_read";

export interface SignalHeadlineInput {
  price: number | null | undefined;
  ceiling: number | null | undefined;
  turningPoint: number | null | undefined;
  floor: number | null | undefined;
}

export interface SignalHeadline {
  headline: string;
  /** The level the headline is about; null when nothing was read. */
  barLevel: { name: SignalLevelName; price: number } | null;
  /** "1 point above the price", "at the price", "12 points below the price"; empty when barLevel is null. */
  barPhrase: string;
  state: SignalHeadlineState;
}

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * A distance in points as words: "1 point", "12 points", "0.42 points"; null when it rounds to nothing
 * (whole points for an index-sized price, cents otherwise).
 */
export function pointsText(distance: number, price: number): string | null {
  const abs = Math.abs(distance);
  if (!Number.isFinite(abs)) return null;
  if (price >= INDEX_SIZED_PRICE) {
    const r = Math.round(abs);
    if (r === 0) return null;
    return `${r.toLocaleString("en-US")} ${r === 1 ? "point" : "points"}`;
  }
  const v = Math.round(abs * 100) / 100;
  if (v === 0) return null;
  if (v < 1) return `${v.toFixed(2)} points`;
  return `${v.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${v === 1 ? "point" : "points"}`;
}

/**
 * A level's price as drawn on the card: whole numbers for an index-sized price, cents under it, so the number
 * and the distance beside it agree. "n/a" when the level was not read.
 */
export function levelText(level: number | null | undefined, price: number | null | undefined): string {
  if (!fin(level)) return "n/a";
  if (fin(price) && price < INDEX_SIZED_PRICE) return level.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return Math.round(level).toLocaleString("en-US");
}

/** Where a level is from the price: "1 point above the price", "12 points below the price", "at the price". */
export function distancePhrase(level: number, price: number): string {
  const t = pointsText(level - price, price);
  if (t == null) return "at the price";
  return `${t} ${level > price ? "above" : "below"} the price`;
}

const within = (level: number, price: number, fraction: number) => Math.abs(level - price) / price <= fraction;

export function signalHeadline(m: SignalHeadlineInput): SignalHeadline {
  const none: SignalHeadline = { headline: "Levels not read", barLevel: null, barPhrase: "", state: "not_read" };
  if (!fin(m.price) || m.price <= 0) return none;
  const price = m.price;
  const tp = fin(m.turningPoint) ? m.turningPoint : null;
  const ceiling = fin(m.ceiling) ? m.ceiling : null;
  const floor = fin(m.floor) ? m.floor : null;
  const out = (headline: string, state: SignalHeadlineState, name: SignalLevelName, level: number): SignalHeadline =>
    ({ headline, state, barLevel: { name, price: level }, barPhrase: distancePhrase(level, price) });

  if (tp != null && within(tp, price, ON_TURNING_POINT_FRACTION)) return out(`Sitting on the ${TURN}`, "on_turning_point", "turning point", tp);
  if (ceiling != null && within(ceiling, price, AT_LEVEL_FRACTION)) return out(`At the ${UP}`, "at_ceiling", "ceiling", ceiling);
  if (floor != null && within(floor, price, AT_LEVEL_FRACTION)) return out(`At the ${DOWN}`, "at_floor", "floor", floor);
  if (tp != null) {
    return price > tp
      ? out(`Above the ${TURN}`, "above_turning_point", "turning point", tp)
      : out(`Below the ${TURN}`, "below_turning_point", "turning point", tp);
  }
  if (ceiling != null && price > ceiling) return out(`Above the ${UP}`, "above_ceiling", "ceiling", ceiling);
  if (floor != null && price < floor) return out(`Below the ${DOWN}`, "below_floor", "floor", floor);
  if (ceiling != null && floor != null) {
    // The bar carries the nearer of the two; a tie goes to the ceiling.
    return ceiling - price <= price - floor
      ? out(`Between ${DOWN} and ${UP}`, "between", "ceiling", ceiling)
      : out(`Between ${DOWN} and ${UP}`, "between", "floor", floor);
  }
  // Only one of the two was read: say only what is known.
  if (ceiling != null) return out(`Below the ${UP}`, "below_ceiling", "ceiling", ceiling);
  if (floor != null) return out(`Above the ${DOWN}`, "above_floor", "floor", floor);
  return none;
}

export interface SignalReadInput {
  price: number | null | undefined;
  turningPoint: number | null | undefined;
  /** The side the price is on, from the map's read at the price; null when the map does not say. */
  side: "calmer" | "bigger" | null | undefined;
  /** Set when the option data is not current: the line then says whose map it is reading. */
  stale?: "last_session" | "held" | null;
}

/**
 * The one-line read under the headline: the turning point first, what swings tend to do on the price's side
 * of it, and what changes across it. Descriptive: it names a condition, never an action. Each
 * sentence carries its own hedge ("tend to", "tends to"). On data that is not current the line opens with
 * whose map it is ("On the last session's map: ..."), so it never reads as a live read. Empty when there is no price.
 */
export function signalRead(m: SignalReadInput): string {
  if (!fin(m.price) || m.price <= 0) return "";
  const whose = m.stale === "held" ? "On the last good read of the map: " : m.stale === "last_session" ? "On the last session's map: " : "";
  if (!fin(m.turningPoint)) {
    return m.stale === "held" ? "No turning point was read on the last good read of the option map."
      : m.stale === "last_session" ? "No turning point was read on the last session's option map."
      : "No turning point was read on today's option map.";
  }
  const tp = levelText(m.turningPoint, m.price);
  if (m.side !== "calmer" && m.side !== "bigger") return `${whose}${tp} ${whose ? "was" : "is"} the turning point. The map does not say which side of it is the calm one.`;
  // Same convention as the plan (shared/todayPlan.ts): a turning point at the price counts as under it.
  const under = m.turningPoint > m.price;
  const here = m.side === "calmer" ? "swings tend to stay small" : "swings tend to run bigger";
  const across = m.side === "calmer" ? "the tape tends to speed up" : "the tape tends to calm down";
  return `${whose}${whose ? (under ? "below" : "above") : under ? "Below" : "Above"} ${tp}, ${here}. ${under ? "Clear" : "Lose"} it and ${across}.`;
}
