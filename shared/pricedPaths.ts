// shared/pricedPaths.ts
//
// The priced paths of a symbol (owner review of Sunday, December 20, 2026, R-M3: SPX, SPY, QQQ, IWM, NDX and VIX): three
// marks of the option-priced distribution at each date. 1 in 4 of it is above the top line, 1 in 4 below the bottom line,
// half on each side of the middle. Priced paths, not forecasts: nothing here says where the price goes, and no model is
// trained (that is R-M1). Pure.
//
//   - The six: each expiry's own option prices, strike by strike (shared/impliedRange.ts), one mark per expiry, so a chain
//     that prices falls dearer than rises shows it. The middle is that expiry's own, not the price now.
//   - VIX: the same, around each expiry's futures price (its options are not priced on the VIX now). VIX options settle at
//     the open of their last day, so its marks are opening settlements, never a close.
//   - Any other ticker: at-the-money option volatility alone (server/tickerProjection.ts), a symmetric width around the
//     price now. Its lines are "about" 1 in 4, and its middle is an assumption, not a price.
//
// The lines are named by what they mark ("Top 25%", "Middle", "Bottom 25%"): the model view above calls the ends of one
// expected move its Upper and Lower paths, which are other prices.
import { fullDate } from "./fullDate";
import { impliedForChain, rangeOf, sessionsUntil } from "./impliedRange";
import type { StrikeQuote } from "./impliedClose";
import { etDate, isTradingDay } from "./exchangeCalendar";
import { etTimeLabel } from "./etTime";

export const PATH_SYMBOLS = [
  { key: "$SPX", name: "SPX", candles: "^GSPC" }, { key: "SPY", name: "SPY", candles: "SPY" }, { key: "QQQ", name: "QQQ", candles: "QQQ" },
  { key: "IWM", name: "IWM", candles: "IWM" }, { key: "$NDX", name: "NDX", candles: "$NDX" }, { key: "$VIX", name: "VIX", candles: "$VIX" },
] as const;
export type PathName = (typeof PATH_SYMBOLS)[number]["name"];
export const PATH_SESSIONS = 10;
/** The lines' names, as the tiles, the chart and the line under it print them. */
/**
 * The baseline for a level's words on the chart: on its line, else under it, else just clear of the candles beside it, on
 * the nearer side. `spans` are the drawn tops and bottoms of the candles the words would cross, and of words already
 * placed. Null when no place is free; the caller then draws them over the candles.
 */
export function levelTextY(line: number, spans: ReadonlyArray<readonly [number, number]>, top: number, bottom: number): number | null {
  const UP = 10, DOWN = 3;
  const free = (b: number) => b - UP >= top && b + DOWN <= bottom && spans.every(([a, z]) => z < b - UP || a > b + DOWN);
  const beside = spans.flatMap(([a, z]) => [a - DOWN - 2, z + UP + 2]).sort((a, b) => Math.abs(a - line) - Math.abs(b - line));
  return [line - 4, line + 13, ...beside].find(free) ?? null;
}

export const MARK_NAME = { upper: "Top 25%", base: "Middle", lower: "Bottom 25%" } as const;
/** The mark the tiles and figures quote: a week of sessions out, or the last one when the paths end sooner. */
export const PATH_FIGURE_DAY = 5;
/** How often a symbol that was read is read again, in the regular session and outside it. One that failed is asked again alone after PATH_HOLD_MS. */
export const PATH_HOLD_MS = 120_000, PATH_HOLD_CLOSED_MS = 15 * 60_000;
/** The six give way to the screens: no read is started, the first included, while more than this many of the 100 requests a minute are spent. */
export const PATH_YIELD_AT = 70;

export interface PathMark { /** Sessions from now, 1 the next close. */ day: number; date: string; lower: number; base: number; upper: number; /** The middle 80%, where it is placed. */ low80?: number | null; high80?: number | null }
export interface PricedPath {
  name: string; state: "ok" | "not_read"; /** Why it is not read. */ reason: string | null;
  spot: number | null; /** When the option chain was quoted (Schwab's own time). */ priceAsOfMs: number | null; /** A copy served because a fresh read failed. */ stale: boolean; /** The market is closed and this is the finished session's chain. */ lastSession: boolean;
  marks: PathMark[]; from: "at-the-money option volatility" | "each expiry's option prices" | null;
}
export interface PricedPathsReply { asOfMs: number; paths: PricedPath[]; /** The next read was put off for the screens. */ putOff: boolean; cost: string }

/** What the paths are, said in every state; with paths drawn, what Upper and Lower mark is said too. */
export const PATHS_NAME = "Priced paths, not forecasts";
/** The line under the heading, by what the paths are read from: only a symbol read from its own strikes says "1 in 4" outright. */
export function pathsLine(p: Pick<PricedPath, "name" | "from">): string {
  if (p.from === "at-the-money option volatility") return `${PATHS_NAME}: about 1 in 4 closes past each outer line, from at-the-money option volatility.`;
  return `${PATHS_NAME}: options price 1 in 4 ${p.name === "VIX" ? "opening settlements" : "closes"} above the top line, 1 in 4 below the bottom.`;
}
/** Not read yet: the read is running, or it waits for the screens' own requests. Both are asked for again soon. */
export const READING_WHY = "being read now", WAIT_WHY = "waiting for the screens' own requests";
export const pathPending = (reason: string | null): boolean => reason === READING_WHY || reason === WAIT_WHY;
export const PATHS_DETAIL_LABEL = "how they are priced, the record";
/** The option-chain reads behind the drawn ticker's own projection (server/stockProjection.ts): its at-the-money volatility, its gamma map to 45 days in four parts, and SPY's volatility for the link. */
export const PROJECTION_CHAIN_READS = 6, PROJECTION_ASK_MS = 5 * 60_000;
export const PATHS_COST = `Cost: one option-chain read per symbol, at most ${PATH_SYMBOLS.length} every ${PATH_HOLD_MS / 60_000} minutes in the session and every ${PATH_HOLD_CLOSED_MS / 60_000} minutes when closed. A symbol that failed is asked again by itself after ${PATH_HOLD_MS / 60_000} minutes. The reads run only while this card is open, are shared by every screen, and none is started, the first included, while more than ${PATH_YIELD_AT} of the 100 requests a minute are in use. The ticker drawn also has its own projection read, for the levels and the link in these Details: at most ${PROJECTION_CHAIN_READS} option-chain reads every ${PROJECTION_ASK_MS / 60_000} minutes (${PROJECTION_CHAIN_READS - 1} for SPX or SPY, none for VIX), sooner after a failed one, and daily prices. It is not held back for the screens. The candles are one read a minute.`;
export const NO_OPTIONS_WHY = "no usable option prices came back";

const fin = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
export const notReadPath = (name: string, reason: string, spot: number | null = null): PricedPath => ({ name, state: "not_read", reason, spot, priceAsOfMs: null, stale: false, lastSession: false, marks: [], from: null });

export interface BandLike { day: number; date: string; q10: number; q25: number; q50: number; q75: number; q90: number }
/** Two-sided middles by strike for each expiry of a chain. `keep` leaves contracts out (another settlement); non-standard ones always are. */
export function expiryQuotes(chain: any, keep: (contract: any) => boolean = () => true): Array<{ expiry: string; quotes: StrikeQuote[] }> {
  const out = new Map<string, Map<number, StrikeQuote>>();
  for (const [side, map] of [["callMid", chain?.callExpDateMap], ["putMid", chain?.putExpDateMap]] as const) {
    for (const [key, strikes] of Object.entries<any>(map ?? {})) {
      const day = key.split(":")[0], by = out.get(day) ?? new Map<number, StrikeQuote>();
      out.set(day, by);
      for (const [sk, list] of Object.entries<any>(strikes ?? {})) for (const c of list ?? []) {
        const strike = Number(sk), bid = Number(c?.bid), ask = Number(c?.ask);
        if (c?.nonStandard === true || !(strike > 0) || !(bid > 0) || !(ask >= bid) || !keep(c)) continue;
        const q = by.get(strike) ?? { strike, callMid: null, putMid: null };
        q[side] = (bid + ask) / 2; by.set(strike, q);
      }
    }
  }
  return [...out].map(([expiry, by]) => ({ expiry, quotes: [...by.values()] }));
}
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
export interface ExpiryReadOpts {
  today: string;
  /** The price now, for a symbol whose options are priced on it (the read checks the chain against it). Left out for VIX: each expiry's own futures price. */
  spot?: number | null;
  /** Today's own expiry has still to settle, so today is session 1. */
  todayCounts?: boolean;
  /** Sessions to show at most. */
  maxDay?: number;
}
/** One mark per expiry from its own option prices, strike by strike; an expiry whose middle half cannot be placed is left out, with why. */
export function marksFromExpiries(expiries: ReadonlyArray<{ expiry: string; quotes: readonly StrikeQuote[] }>, o: ExpiryReadOpts): { marks: PathMark[]; why: string | null } {
  const marks: PathMark[] = [];
  let why: string | null = null;
  // sessionsUntil counts from today on a trading day, but from the next session (as 0) on a weekend or a holiday: there the
  // first session ahead is 1 as well, never a second mark on the same spot.
  const first = o.todayCounts || !isTradingDay(o.today) ? 1 : 0;
  for (const e of expiries.slice().sort((a, b) => a.expiry.localeCompare(b.expiry))) {
    if (e.expiry < o.today || (e.expiry === o.today && !o.todayCounts)) continue;
    const day = sessionsUntil(o.today, e.expiry) + first;
    if (o.maxDay != null && day > o.maxDay) continue;
    const f = o.spot ?? parityForward(e.quotes);
    if (f == null) { why ??= `the ${fullDate(e.expiry)} expiry has no strike quoted on both sides`; continue; }
    const read = impliedForChain(f, e.quotes);
    const r = read.state === "ok" ? rangeOf(read.buckets) : null;
    if (!r || !fin(r.q25) || !fin(r.q50) || !fin(r.q75)) { why ??= `the ${fullDate(e.expiry)} expiry: ${read.reason ?? "its strikes stop short of the middle half"}`; continue; }
    marks.push({ day, date: e.expiry, lower: r.q25, base: r.q50, upper: r.q75, low80: r.q10, high80: r.q90 });
  }
  return { marks, why: marks.length ? null : why ?? NO_OPTIONS_WHY };
}
/** The mark the figures quote: the PATH_FIGURE_DAY one, else the nearest before it, else the first. */
export function figureMark(marks: readonly PathMark[], day: number = PATH_FIGURE_DAY): PathMark | null {
  return marks.filter((m) => m.day <= day).slice(-1)[0] ?? marks[0] ?? null;
}
export const pathPx = (x: number, spot: number): string => (spot >= 1000 ? Math.round(x).toLocaleString("en-US") : x.toFixed(2));
/** When a chain was quoted: the time alone today, the full date on any other day. */
export function quotedAt(ms: number, nowMs: number): string {
  return etDate(ms) === etDate(nowMs) ? etTimeLabel(ms) : `${fullDate(etDate(ms))}, ${etTimeLabel(ms)}`;
}
/** The line under the chart: whose figures they are, for which settlement, and when their options were quoted. */
export function pathsReadLine(o: { six: boolean; name: string; mark: PathMark; spot: number; priceAsOfMs: number | null; nowMs: number; stale: boolean; candles: boolean }): string {
  const at = (n: number) => `${pathPx(n, o.spot)} (${pathPct(n, o.spot)})`;
  return `${o.six ? "Tile: " : `${MARK_NAME.upper} ${at(o.mark.upper)}, ${MARK_NAME.lower} ${at(o.mark.lower)}, `}${fullDate(o.mark.date)}${o.name === "VIX" ? " open" : ""} · ${o.priceAsOfMs == null ? "quote time not stated" : `quoted ${quotedAt(o.priceAsOfMs, o.nowMs)}`}${o.stale ? " (older)" : ""}${o.candles ? "" : " · candles not read"}`;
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
