// shared/pricedPaths.ts
//
// The Upper, Base and Lower paths option prices give a symbol (owner review of Sunday, December 20, 2026, R-M3: SPX, SPY,
// QQQ, IWM, NDX and VIX). A path is a mark of the option-priced distribution of the close at each date: 1 in 4 of it is
// above Upper, 1 in 4 below Lower, and Base is its middle. Priced paths, not forecasts: nothing here says where the price
// goes, and no model is trained (that is R-M1). Pure.
//
//   - A stock, a fund or an index: its own at-the-money option volatility for each session's close, with the middle at the
//     price now (server/tickerProjection.ts), so Base is flat.
//   - VIX: its options are priced on VIX futures, not on the VIX now, so a spread around today's VIX would not be what they
//     price. Each expiry's own prices are read instead (shared/impliedRange.ts), one mark per expiry; Base then bends to
//     where the middle of each expiry is. They settle at the open of their last day.
import { fullDate } from "./fullDate";
import { impliedForChain, rangeOf, sessionsUntil } from "./impliedRange";
import type { StrikeQuote } from "./impliedClose";

export const PATH_SYMBOLS = [
  { key: "$SPX", name: "SPX", candles: "^GSPC" }, { key: "SPY", name: "SPY", candles: "SPY" }, { key: "QQQ", name: "QQQ", candles: "QQQ" },
  { key: "IWM", name: "IWM", candles: "IWM" }, { key: "$NDX", name: "NDX", candles: "$NDX" }, { key: "$VIX", name: "VIX", candles: "$VIX" },
] as const;
export type PathName = (typeof PATH_SYMBOLS)[number]["name"];
export const PATH_SESSIONS = 10;
/** The mark the tiles and figures quote: a week of sessions out, or the last one when the paths end sooner. */
export const PATH_FIGURE_DAY = 5;
/** How often the six are read again in the regular session, and outside it. */
export const PATH_HOLD_MS = 120_000, PATH_HOLD_CLOSED_MS = 15 * 60_000;
/** The six give way to the screens: no new read while more than this many of the 100 requests a minute are spent. */
export const PATH_YIELD_AT = 70;

export interface PathMark { /** Sessions from now, 1 the next close. */ day: number; date: string; lower: number; base: number; upper: number; /** The middle 80%, where it is placed. */ low80?: number | null; high80?: number | null }
export interface PricedPath {
  name: string; state: "ok" | "not_read"; /** Why it is not read. */ reason: string | null;
  spot: number | null; priceAsOfMs: number | null; stale: boolean;
  marks: PathMark[]; from: "each session's option volatility" | "each expiry's option prices" | null;
}
export interface PricedPathsReply { asOfMs: number; paths: PricedPath[]; /** The next read was put off for the screens. */ putOff: boolean; cost: string }

/** What the paths are, said in every state; with paths drawn, what Upper and Lower mark is said too. */
export const PATHS_NAME = "Priced paths, not forecasts";
export const PATHS_LINE = `${PATHS_NAME}: options price a 1 in 4 chance of a close above Upper, 1 in 4 below Lower.`;
export const PATHS_DETAIL_LABEL = "how they are priced, the record";
export const PATHS_COST = `Cost: one option-chain read per symbol, at most ${PATH_SYMBOLS.length} every ${PATH_HOLD_MS / 60_000} minutes in the session (${PATH_HOLD_CLOSED_MS / 60_000} minutes when closed), only while this card is open, shared by every screen, and put off while more than ${PATH_YIELD_AT} of the 100 requests a minute are in use.`;
export const NO_OPTIONS_WHY = "no usable option prices came back";

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
export const notReadPath = (name: string, reason: string, spot: number | null = null): PricedPath => ({ name, state: "not_read", reason, spot, priceAsOfMs: null, stale: false, marks: [], from: null });

export interface BandLike { day: number; date: string; q10: number; q25: number; q50: number; q75: number; q90: number }
/** The paths of a volatility cone's bands: its 25th, 50th and 75th marks, session by session. */
export function marksFromBands(bands: readonly BandLike[]): PathMark[] {
  return bands.filter((b) => fin(b.q25) && fin(b.q50) && fin(b.q75) && b.q25 <= b.q50 && b.q50 <= b.q75)
    .map((b) => ({ day: b.day, date: b.date, lower: b.q25, base: b.q50, upper: b.q75, low80: fin(b.q10) ? b.q10 : null, high80: fin(b.q90) ? b.q90 : null }));
}
/** The futures price an expiry's options are priced on: strike + call - put where the two middles are closest. */
export function parityForward(quotes: readonly StrikeQuote[]): number | null {
  const both = quotes.filter((q): q is StrikeQuote & { callMid: number; putMid: number } => fin(q.callMid) && fin(q.putMid))
    .sort((a, b) => Math.abs(a.callMid - a.putMid) - Math.abs(b.callMid - b.putMid));
  return both.length ? both[0].strike + both[0].callMid - both[0].putMid : null;
}
/** One mark per expiry from its own option prices, read around that expiry's own futures price (VIX options are not priced on the VIX now); an expiry whose middle half cannot be placed is left out, with why. */
export function marksFromExpiries(expiries: ReadonlyArray<{ expiry: string; quotes: readonly StrikeQuote[] }>, today: string): { marks: PathMark[]; why: string | null } {
  const marks: PathMark[] = [];
  let why: string | null = null;
  for (const e of expiries.slice().sort((a, b) => a.expiry.localeCompare(b.expiry))) {
    const f = parityForward(e.quotes);
    if (f == null) { why ??= `the ${fullDate(e.expiry)} expiry has no strike quoted on both sides`; continue; }
    const read = impliedForChain(f, e.quotes);
    const r = read.state === "ok" ? rangeOf(read.buckets) : null;
    if (!r || !fin(r.q25) || !fin(r.q50) || !fin(r.q75)) { why ??= `the ${fullDate(e.expiry)} expiry: ${read.reason ?? "its strikes stop short of the middle half"}`; continue; }
    marks.push({ day: Math.max(1, sessionsUntil(today, e.expiry)), date: e.expiry, lower: r.q25, base: r.q50, upper: r.q75, low80: r.q10, high80: r.q90 });
  }
  return { marks, why: marks.length ? null : why ?? NO_OPTIONS_WHY };
}
/** The mark the figures quote: the PATH_FIGURE_DAY one, else the nearest before it, else the first. */
export function figureMark(marks: readonly PathMark[], day: number = PATH_FIGURE_DAY): PathMark | null {
  return marks.filter((m) => m.day <= day).slice(-1)[0] ?? marks[0] ?? null;
}
export const pathPx = (x: number, spot: number): string => (spot >= 1000 ? Math.round(x).toLocaleString("en-US") : x.toFixed(2));
/** The line under the chart: whose figures they are, for which close, and when they were read. */
export function pathsReadLine(o: { six: boolean; mark: PathMark; spot: number; readAt: string; stale: boolean; candles: boolean }): string {
  const at = (n: number) => `${pathPx(n, o.spot)} (${pathPct(n, o.spot)})`;
  return `${o.six ? "The tile shows " : `Upper ${at(o.mark.upper)}, Lower ${at(o.mark.lower)} for `}${fullDate(o.mark.date)} · read ${o.readAt}${o.stale ? " (older)" : ""}${o.candles ? "" : " · candles not read"}`;
}
/** Most words of a reason on the card's face, so the face stays within 40; the whole reason is in the Details. */
export const WHY_FACE_WORDS = 18;
export function pathsWhyLine(symbol: string, why: string): string {
  const w = why.trim().split(/\s+/);
  return `${symbol} not read: ${w.length > WHY_FACE_WORDS ? `${w.slice(0, WHY_FACE_WORDS).join(" ").replace(/[,;:(]+$/, "")}…` : `${w.join(" ").replace(/\.$/, "")}.`}`;
}
/** "+1.4%" from the price now. */
export function pathPct(x: number, spot: number): string {
  const v = Math.round((x / spot - 1) * 1000) / 10;
  return v === 0 ? "0.0%" : `${v > 0 ? "+" : "-"}${Math.abs(v).toFixed(1)}%`;
}
