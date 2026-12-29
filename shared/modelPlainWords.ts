// The Models tab's figures in plain words (owner review, December 20, 2026, R-M3 and R-M7: "vol elevated, last recal ...
// say it once, plainly"). The server's stored keys and labels (DECEL, "Vol Bid Up", "grind up into pin") stay as they are:
// records and the Discord post are keyed on them. A screen says the words from here. Pure.
import { flipNear } from "./flipNear";
import { levelCalcWord } from "./levelPlainName";
import type { DexSlopeSign } from "./gammaRegime";

// A figure that rounds to nothing has no sign: "$0 million", never "-$0 million".
const dollars = (n: number, unit: "M" | "B", digits: number) => `${Number(Math.abs(n).toFixed(digits)) === 0 ? "" : n > 0 ? "+" : "-"}$${Math.abs(n).toFixed(digits)}${unit === "M" ? " million" : " billion"}`;
/** A signed dollar figure in words: "+$320 million", "-$1.25 billion". */
export const signedDollars = (n: number | null | undefined, unit: "M" | "B"): string => (n == null || !Number.isFinite(n) ? "not read" : dollars(n, unit, unit === "M" ? 0 : 2));

/** What modelled hedging does at this price, from the model's gamma zone. */
export function hedgingWords(zone: string | null | undefined): string {
  return zone === "y+" ? "hedging calms moves" : zone === "y-" ? "hedging adds to moves" : "hedging side not read";
}
/**
 * Which options a view's hedging side was counted from (server/models.ts sets it where it decides the side): the Signals
 * map's one expiry, or this view's own count of every expiry out to so many days on one chain.
 */
export type SideSet = { from: "map"; expiry: string } | { from: "own"; days: number; chain: string };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}, ${iso.slice(0, 4)}`;
/** The set in a few words: "Dec 24, 2026 expiry", "every S&P 500 expiry to 100 days". Null when a stored build does not say. */
export function sideSetWords(s: SideSet | null | undefined): string | null {
  if (!s) return null;
  return s.from === "map" ? `${day(s.expiry)} expiry` : `every ${s.chain === "$SPX" ? "S&P 500" : s.chain} expiry to ${s.days} days`;
}
/** The same where it is said about the price now: whose options, the price at which it changes, and how far that is. */
export const hedgingHere = (zone: string | null | undefined, spot: number | null | undefined, turningPoint: number | null | undefined, set?: SideSet | null): string => {
  const by = sideSetWords(set);
  return `${hedgingWords(zone)}${zone === "y+" || zone === "y-" ? `${by ? ` (${by})` : ""}; ${flipNear(spot, turningPoint)}` : ""}`;
};
/** The sign of the modelled position's change as the price rises. A sign only, no size. */
export const positionSlopeWords = (s: DexSlopeSign): string => ({ positive: "moves up", negative: "moves down", flat: "stays about the same", unavailable: "not read" })[s];
/** Stored path label to words. It is a hand-set rule, so the screen says that beside it. */
export function modelRulePath(path: string | null | undefined): string {
  const p = String(path ?? "");
  if (/unknown/.test(p)) return "not stated, because the hedging side was not read";
  const way = /\bup\b/.test(p) ? "up" : /\bdown\b/.test(p) ? "down" : null;
  if (/^liquid path/.test(p) && way) return `room to move ${way}`;
  if (/^grind/.test(p) && way) return `slow drift ${way}`;
  return "inside a range";
}
/** How sharply the time-decay pull changes near the price, against its average ("DECEL", "STEADY", "EXPANDING"). */
export function decaySlopeWords(label: string, rate: number): string {
  const how = label === "DECEL" ? "changes fast near this price" : label === "EXPANDING" ? "changes little near this price" : "steady";
  return `${how} (${rate.toFixed(1)} times its average)`;
}
/** How much modelled hedging sits on each named wall, for a level that carries its size; null when none does. Dollars per 1% move. */
export function wallSizesLine(ls: ReadonlyArray<{ name: string; gex: number | null | undefined }>): string | null {
  const got = ls.filter((l) => l.gex != null && Number.isFinite(l.gex));
  return got.length ? `Modelled hedging on each, for a 1% move: ${got.map((l) => `${l.name} ${dollars(Math.abs(l.gex!) / 1e6, "M", 1).replace("+", "")}`).join(", ")}.` : null;
}
/** What moved since the last session ("Vol Bid Up", "Charm Pressing"); null when nothing did. */
export function sinceLastSessionWords(label: string | null | undefined): string | null {
  const m: Record<string, string> = { "Vol Bid Up": "VIX up a point or more", "Vol Offered": "VIX down a point or more" };
  return m[String(label ?? "")] ?? null;
}
/** Whose options a view's dollars count. */
export const dollarBasis = (chain: string | null | undefined): string | null => (chain === "$SPX" ? "S&P 500 options" : chain === "SPY" ? "SPY options" : null);
/** The same on a view whose levels are the Signals map's (0DTE and Week): the dollars are another count, and say so. */
export const ownCountBasis = (chain: string | null | undefined, mapLevels: boolean): string | null => { const by = dollarBasis(chain); return mapLevels && by ? `the model's own count of ${by}, which can differ from the map's` : by; };
/** A dollar figure in its own unit, signed: "-$22.20 billion", "+$950 million". */
export const signedSize = (n: number | null | undefined): string => (n != null && Math.abs(n) >= 1e9 ? signedDollars(n / 1e9, "B") : signedDollars(n == null ? null : n / 1e6, "M"));
/** The view's modelled hedging as a figure, its share of everything counted, and whose options: no size word. */
export function hedgingSizeLine(h: { net: number; gross: number; chain: string } | null | undefined, mapLevels = false): string {
  if (!h || !Number.isFinite(h.net) || !(h.gross > 0)) return "modelled hedging for a 1% move: not read";
  return `modelled hedging for a 1% move: ${signedSize(h.net)}, ${(Math.abs(h.net) / h.gross * 100).toFixed(1)}% of all calls and puts counted (${ownCountBasis(h.chain, mapLevels) ?? "chain not stated"})`;
}
/** How far the time-decay pull moved since the last session, in billions, with whose options; null with nothing to compare. */
export function decayChangeLine(nowB: number | null | undefined, prevB: number | null | undefined, chain: string | null | undefined): string | null {
  if (nowB == null || prevB == null || !Number.isFinite(nowB) || !Number.isFinite(prevB)) return null;
  const by = dollarBasis(chain);
  return `time-decay pull changed by ${signedSize((nowB - prevB) * 1e9)}${by ? ` (${by})` : ""}`;
}
/** The three-month VIX against the VIX. */
export function vixTermWords(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return "three-month VIX not read";
  return `three-month VIX is ${ratio.toFixed(2)} times the VIX`;
}

// ── The hand-set table (server/mmMatrix.ts) ───────────────────────────────────────────────────────────────────────
export type MatrixRegime = "LONG_GAMMA" | "NEUTRAL" | "SHORT_GAMMA" | "VANNA_DRIVEN" | "CHARM_DRIVEN";
export type MatrixAction = "defend" | "accelerate" | "fade" | "pin" | "capitulate";
/** The five rows, short for the table; `means` is the rule behind each. */
export const MATRIX_ROW: Readonly<Record<MatrixRegime, { name: string; means: string }>> = {
  LONG_GAMMA: { name: "hedging calms moves", means: "The model's total is positive: dealers trade against the move." },
  NEUTRAL: { name: "too close to call", means: "The model's total was not read, or, on 0DTE and Week, is under $1 billion of SPY options, a line set by hand." },
  SHORT_GAMMA: { name: "hedging adds to moves", means: "The model's total is negative: dealers trade with the move." },
  VANNA_DRIVEN: { name: "volatility leads", means: "The VIX moved a point or more since the last session. On 0DTE and Week the effect on SPY options must also pass $100 million, a line set by hand." },
  CHARM_DRIVEN: { name: "time decay leads", means: "It is Thursday or Friday, and the time-decay pull changes fast near the price." },
};
/** What modelled hedging does in a cell. */
export const MATRIX_ACTION: Readonly<Record<MatrixAction, string>> = {
  defend: "slows drops", accelerate: "adds to moves", fade: "slows rallies", pin: "holds near", capitulate: "steps back",
};
/** The line over the table: where the model places the price. */
export const matrixHere = (row: MatrixRegime, zone: string): string => `${MATRIX_ROW[row].name}, price ${zone}`;

// ── The 13-week chart (server/quarterlyTrajectory.ts) ─────────────────────────────────────────────────────────────
/** The chart's lines. The middle is today's price: the band has no direction of its own. */
export const WEEKS_LINES = { upper: "Upper line", middle: "Middle, today's price", lower: "Lower line", tilt: "Hand-set tilt, not a forecast" } as const;
export const weeksMeans = (source: string | null | undefined): string => `${source === "spx_atm_iv_term" ? "Option prices" : "Recent moves"} put about 16 closes in 100 above the upper line and 16 in 100 below the lower one. The middle is today's price, so the band points neither way.`;
/** The band's source, and what to know when it is the fallback. */
export const weeksSource = (s: string | null | undefined): string =>
  s === "spx_atm_iv_term" ? "Width from Schwab's S&P 500 option prices" : s === "realized_20d" ? "Width from the last 20 sessions' moves: option prices were not read" : "Width: source not stated";

/** The Details of the 13-week card: how the band and the tilt are made, one plain line each, with what each input read. */
export function weeksDetails(t: {
  sigmaSource?: string | null; oneMove: string | null; inner: [string, string] | null; tiltYear: number; eventWeeks: number | null;
  realized: number | null; vix: number | null; vix9d: number | null; vix3m: number | null; skew: number | null;
  tilts: { score: number; hedging: number; vixTerm: number; skew: number | null; total: number };
}): string[] {
  const pc = (x: number, d = 2) => `${x > 0 ? "+" : x < 0 ? "-" : ""}${Math.abs(x * 100).toFixed(d)}%`, n1 = (x: number | null) => (x == null || !Number.isFinite(x) ? "not read" : x.toFixed(1));
  return [
    `${weeksSource(t.sigmaSource)}. ${t.oneMove ? `One typical move by the last week is ±${t.oneMove}. ` : ""}${t.inner ? `Eight closes in ten are priced between ${t.inner[0]} and ${t.inner[1]}. ` : ""}These shares have not been tested against what followed.`,
    `Volatility read: VIX ${n1(t.vix)}, nine-day ${n1(t.vix9d)}, three-month ${n1(t.vix3m)}, skew index ${n1(t.skew)}; the S&P 500's own moves over 20 sessions ${t.realized == null ? "not read" : `${(t.realized * 100).toFixed(1)}% a year`}.`,
    `The dashed tilt adds ${pc(t.tilts.total)} a week (${pc(t.tiltYear, 1)} a year) by hand-set rules: the desk score ${pc(t.tilts.score)}, hedging ${pc(t.tilts.hedging)}, VIX against three months ${pc(t.tilts.vixTerm)}, skew ${t.tilts.skew == null ? "not read" : pc(t.tilts.skew)}. It has no record and is not part of the band.`,
    `${t.eventWeeks ?? "No"} of the 13 weeks hold a Fed decision or a monthly option expiry (dashed upright lines). Nothing is added for them: option prices already carry them.`,
  ];
}
/** The levels line's ink-free words for a price past the turning point, used by the three-zone strip. */
export const betweenWords = (down: string, up: string): string => `Between the ${down} and the ${up}`;
/** "Turning point 7,452, 12 points above the price". */
export function turningPointLine(level: number, spot: number, px: (n: number) => string): string {
  const d = Math.round(level - spot);
  return `${levelCalcWord("net-zero")} ${px(level)}, ${d === 0 ? "at the price" : `${Math.abs(d).toLocaleString("en-US")} points ${d > 0 ? "above" : "below"} the price`}`;
}

/** The table's own cell in one sentence: what it says hedging does there, the heaviest of its three hand-set weights, and the move. */
export function matrixSummary(c: { pUp: number; pDown: number; pPin: number; action: MatrixAction; magnitude: number | null }): string {
  const top = Math.max(c.pUp, c.pDown, c.pPin), ways = [c.pUp === top ? "up" : null, c.pDown === top ? "down" : null, c.pPin === top ? "staying near this price" : null].filter((x): x is string => !!x);
  return `The table's cell for this: hedging ${MATRIX_ACTION[c.action]}; most hand-set weight on ${ways.join(" and ")} (${top} of 100); ${c.magnitude != null ? `typical move ±${c.magnitude} points` : "move not worked out, VIX not read"}.`;
}

// ── The way to the random-walk map (R-M12) ────────────────────────────────────────────────────────────────────────
export const WALK_MAP_NAME = "0DTE random-walk (Wiener) map";
export const WALK_MAP_LINE = "is on Heatseeker: the range option prices allow into today's close.";
