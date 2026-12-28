// How near the flip is, said wherever a card says dealer hedging calms or adds to moves (December 28, 2026). A net close
// to zero can carry either sign, so the sentence always says at what price the sign changes and how far that is. It is a
// distance, not a cut-off: nothing here calls a sign strong or weak. Pure.
import { levelCalcWord } from "./levelPlainName";

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
/** Whole points for an index, cents for a fund or a stock. */
const fmt = (n: number, whole: boolean) => n.toLocaleString("en-US", { maximumFractionDigits: whole ? 0 : 2 });

/** "that changes above 7,468, 4 points away". Counted between the two prices as they are printed. */
export function flipNear(spot: number | null | undefined, turningPoint: number | null | undefined): string {
  if (!fin(turningPoint)) return `the ${levelCalcWord("net-zero")}, where that changes, was not read`;
  if (!fin(spot)) return `that changes at ${fmt(turningPoint, turningPoint >= 1000)}; the price was not read, so how near is not known`;
  const whole = spot >= 1000, unit = whole ? 1 : 100, shown = (n: number) => Math.round(n * unit);
  const level = fmt(turningPoint, whole), steps = Math.abs(shown(turningPoint) - shown(spot));
  if (turningPoint === spot) return `that changes at ${level}, the price now`;
  const away = steps === 0 ? `less than ${whole ? "a point" : "0.01"} away` : `${fmt(steps / unit, whole)} ${steps === unit ? "point" : "points"} away`;
  return `that changes ${turningPoint > spot ? "above" : "below"} ${level}, ${away}`;
}
