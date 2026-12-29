// The washout read near the top of Regime (owner's list R2): how many of the 11 S&P sector funds are at an RSI extreme,
// how far SPY is from its averages, and what SPY did after earlier sessions that met the same rule.
//
// The rule (hand-set lines, stated on the card's Details):
//   washed out      more than half the sectors (6 of 11) at RSI 30 or lower, AND SPY 5% or more under its 50-day average;
//   partly          one of the two holds;
//   not washed out  neither holds.
// A sector whose closes were not read is counted as unread. When the unread sectors could change the answer, the read
// is "Not read" with the reason; it is never "not washed out" by default.
//
// The record replays the same rule on every earlier session in the stored closes. An episode starts on the first
// session that meets the rule and the next one cannot start until its 20 sessions are over, so no stretch of market is
// counted twice. With no finished episode there is no record, and the card says so. Every count carries its n, and the
// share of ALL sessions that were higher 20 sessions later is given beside it for scale. Counts of what happened; not
// odds of what comes next. Pure: no clock, no fetch.
import { fullDate } from "./fullDate";

export const SECTOR_FUNDS = ["XLK", "XLF", "XLE", "XLY", "XLP", "XLI", "XLU", "XLV", "XLB", "XLRE", "XLC"] as const;
export const SECTOR_NAMES: Record<string, string> = {
  XLK: "Technology", XLF: "Financials", XLE: "Energy", XLY: "Consumer discretionary", XLP: "Consumer staples", XLI: "Industrials",
  XLU: "Utilities", XLV: "Health care", XLB: "Materials", XLRE: "Real estate", XLC: "Communications",
};
export const WASHOUT = { RSI_DAYS: 14, RSI_LOW: 30, RSI_HIGH: 70, SECTORS_MIN: 6, UNDER_50D: -5, AFTER: 20, AFTER_SHORT: 5 } as const;

export interface Close { date: string; close: number }

/** Wilder's RSI at every close: null until `period` changes have been seen. */
export function rsiSeries(closes: readonly number[], period: number = WASHOUT.RSI_DAYS): Array<number | null> {
  const out: Array<number | null> = closes.map(() => null);
  if (closes.length < period + 1) return out;
  let g = 0, l = 0;
  const at = () => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  for (let i = 1; i <= period; i++) { const d = closes[i] - closes[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= period; l /= period;
  out[period] = at();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    g = (g * (period - 1) + (d >= 0 ? d : 0)) / period;
    l = (l * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = at();
  }
  return out;
}

const tidy = (x: number) => Math.round(x * 1e9) / 1e9;
/** Percent from the average of the last `n` closes ending at `i`; null with fewer closes. */
function fromAverage(closes: readonly number[], i: number, n: number): number | null {
  if (i + 1 < n) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += closes[k];
  return tidy((closes[i] / (s / n) - 1) * 100);
}

export type WashoutState = "washed_out" | "partly" | "not_washed_out" | "not_read";
/** The rule on its measured inputs. `low` sectors at the low extreme, `unread` sectors with no RSI. */
export function washoutState(low: number, unread: number, from50: number | null): WashoutState {
  const sectors = low >= WASHOUT.SECTORS_MIN ? true : low + unread < WASHOUT.SECTORS_MIN ? false : null;
  const under = from50 == null || !Number.isFinite(from50) ? null : from50 <= WASHOUT.UNDER_50D;
  if (sectors === null || under === null) return "not_read";
  return sectors && under ? "washed_out" : sectors || under ? "partly" : "not_washed_out";
}

export interface WashoutEpisode { date: string; after5: number; after20: number }
export interface WashoutRecord {
  /** Finished episodes, oldest first. */
  episodes: WashoutEpisode[];
  n: number; up5: number; up20: number;
  /** An episode whose 20 sessions are not over yet: named, never counted. */
  open: string | null;
  /** Sessions the rule could be checked on, and those it could not (a sector's close missing that day). */
  checked: number; unchecked: number; from: string | null; to: string | null;
  /** Every checked session with 20 later closes: how many were followed by a higher SPY (these windows overlap). */
  allN: number; allUp20: number;
}
export interface WashoutRead {
  state: WashoutState;
  reason: string | null;
  through: string | null;
  /** The closes stop one session short of the last completed one. */
  behind: boolean;
  low: string[]; high: string[]; unread: string[];
  from20: number | null; from50: number | null; from200: number | null;
  record: WashoutRecord | null;
  /** Stored closes put on one price scale, or left out, for a split: one dated line each (shared/sessionAlign.ts). */
  scaled?: string[];
}

/**
 * The read from stored daily closes (oldest first). `expected` is the last completed session, `previous` the one
 * before it: closes that stop earlier than `previous` are too old to describe now.
 */
export function readWashout(bars: Readonly<Record<string, readonly Close[] | undefined>>, expected: string, previous: string): WashoutRead {
  const clean = (sym: string) => (bars[sym] ?? []).filter((b) => Number.isFinite(b.close) && b.close > 0 && b.date <= expected);
  const none = (reason: string, through: string | null): WashoutRead => ({ state: "not_read", reason, through, behind: false, low: [], high: [], unread: [...SECTOR_FUNDS], from20: null, from50: null, from200: null, record: null });
  const spy = clean("SPY");
  if (!spy.length) return none("SPY's daily closes have not come back from Schwab", null);
  const last = spy.length - 1, through = spy[last].date;
  if (through < previous) return none(`SPY's daily closes stop at ${fullDate(through)}`, through);
  const px = spy.map((b) => b.close);
  const rsi = SECTOR_FUNDS.map((sym) => { const s = clean(sym), r = rsiSeries(s.map((b) => b.close)); return new Map(s.map((b, i) => [b.date, r[i]] as const)); });
  const at = (i: number) => {
    const low: string[] = [], high: string[] = [], unread: string[] = [];
    SECTOR_FUNDS.forEach((sym, k) => {
      const v = rsi[k].get(spy[i].date);
      if (v == null) unread.push(sym); else if (v <= WASHOUT.RSI_LOW) low.push(sym); else if (v >= WASHOUT.RSI_HIGH) high.push(sym);
    });
    const from50 = fromAverage(px, i, 50);
    return { low, high, unread, from50, state: washoutState(low.length, unread.length, from50) };
  };
  const now = at(last);
  const reason = now.state !== "not_read" ? null
    : now.from50 == null ? `only ${spy.length} of the 50 daily closes needed for SPY's average were read`
    : `${now.unread.length} of ${SECTOR_FUNDS.length} sector funds have no daily closes to ${fullDate(through)}`;

  const H = WASHOUT.AFTER, ret = (i: number, h: number) => tidy((px[i + h] / px[i] - 1) * 100);
  const episodes: WashoutEpisode[] = [];
  let open: string | null = null, checked = 0, unchecked = 0, from: string | null = null, allN = 0, allUp20 = 0, blockedTo = -1;
  // The first 49 sessions have no 50-day average, so the rule starts on the 50th. The session being read is not its own record.
  for (let i = 49; i < last; i++) {
    const s = at(i).state;
    if (s === "not_read") { unchecked++; continue; }
    checked++; from ??= spy[i].date;
    if (i + H <= last) { allN++; if (ret(i, H) > 0) allUp20++; }
    // `blockedTo` is the last session of the episode before: the next may start on the session after it.
    if (s !== "washed_out" || i <= blockedTo) continue;
    if (i + H <= last) episodes.push({ date: spy[i].date, after5: ret(i, WASHOUT.AFTER_SHORT), after20: ret(i, H) });
    else open = spy[i].date;
    blockedTo = i + H;
  }
  return {
    state: now.state, reason, through, behind: through < expected, low: now.low, high: now.high, unread: now.unread,
    from20: fromAverage(px, last, 20), from50: now.from50, from200: fromAverage(px, last, 200),
    record: { episodes, n: episodes.length, up5: episodes.filter((e) => e.after5 > 0).length, up20: episodes.filter((e) => e.after20 > 0).length, open, checked, unchecked, from, to: checked ? spy[last - 1].date : null, allN, allUp20 },
  };
}

export const WASHOUT_WORDS: Record<WashoutState, string> = {
  washed_out: "Washed out", partly: "Partly washed out", not_washed_out: "Not washed out", not_read: "Not read",
};
const away = (x: number, days: number) => `${Math.abs(x).toFixed(1)}% ${x < 0 ? "under" : "over"} its ${days}-day average`;

/** Below this many episodes the count is said to be too small to lean on. */
export const WASHOUT_SMALL_N = 20;

/** The card's lines: the read, what was measured, and what followed. Every state is written here so its length is tested. */
export function washoutFace(r: WashoutRead): { word: string; measured: string; followed: string; details: string[] } {
  const word = WASHOUT_WORDS[r.state];
  const N = SECTOR_FUNDS.length;
  const measured = r.state === "not_read" ? `${(r.reason ?? "an input is missing").replace(/^./, (c) => c.toUpperCase())}.`
    : `RSI ${WASHOUT.RSI_LOW} or lower: ${r.low.length} of ${N} sectors. SPY ${away(r.from50 as number, 50)}.`;
  const rec = r.record;
  const followed = !rec || rec.n === 0 ? "After earlier washouts: no record yet."
    : `Higher ${WASHOUT.AFTER} sessions after earlier washouts: ${rec.up20} of ${rec.n}.`;
  const names = (xs: string[]) => xs.map((s) => `${SECTOR_NAMES[s] ?? s} (${s})`).join(", ");
  const pct = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}%`;
  const details = [
    `Rule: washed out needs ${WASHOUT.SECTORS_MIN} or more of the ${N} S&P sector funds at a ${WASHOUT.RSI_DAYS}-day RSI of ${WASHOUT.RSI_LOW} or lower and SPY ${Math.abs(WASHOUT.UNDER_50D)}% or more under its 50-day average. One of the two is "partly". The lines are hand-set.`,
    "RSI compares recent gains with recent losses on a scale of 0 to 100: 30 or lower means the falls have dominated, 70 or higher the gains.",
    `The row of marks is the ${N} sectors: amber at RSI ${WASHOUT.RSI_LOW} or lower, blue at ${WASHOUT.RSI_HIGH} or higher, grey between, dashed when not read.`,
    r.through ? `Daily closes to ${fullDate(r.through)}${r.behind ? ", one session behind" : ""}. Today's price is not in it.` : null,
    r.low.length ? `At ${WASHOUT.RSI_LOW} or lower: ${names(r.low)}.` : null,
    r.high.length ? `At ${WASHOUT.RSI_HIGH} or higher: ${names(r.high)}.` : null,
    r.record && r.unread.length ? `Not read: ${names(r.unread)}.` : null,
    r.from50 != null ? `SPY: ${[r.from20 != null ? away(r.from20, 20) : null, away(r.from50, 50), r.from200 != null ? away(r.from200, 200) : "200-day average not read (too few closes)"].filter(Boolean).join("; ")}.` : null,
    rec && rec.from ? `Record: the same rule on ${rec.checked} earlier sessions, ${fullDate(rec.from)} to ${fullDate(rec.to as string)}${rec.unchecked ? `; ${rec.unchecked} more could not be checked` : ""}. A new washout is counted only after the last one's ${WASHOUT.AFTER} sessions are over.` : null,
    ...(rec?.episodes ?? []).map((e) => `${fullDate(e.date)}: SPY ${pct(e.after5)} after ${WASHOUT.AFTER_SHORT} sessions, ${pct(e.after20)} after ${WASHOUT.AFTER}.`),
    rec?.n ? `SPY higher after ${WASHOUT.AFTER_SHORT} sessions: ${rec.up5} of ${rec.n}. After ${WASHOUT.AFTER}: ${rec.up20} of ${rec.n}.${rec.n < WASHOUT_SMALL_N ? ` ${rec.n} ${rec.n === 1 ? "case is" : "cases are"} too few to lean on.` : ""}` : null,
    rec?.open ? `The washout of ${fullDate(rec.open)} is not counted: its ${WASHOUT.AFTER} sessions are not over.` : null,
    rec?.allN ? `For scale: SPY was higher ${WASHOUT.AFTER} sessions later on ${rec.allUp20} of all ${rec.allN} checked sessions (these overlap).` : null,
    ...(r.scaled ?? []).map((x) => `Split. ${x}`),
    "A count of what happened, not odds of what comes next.",
  ].filter((x): x is string => !!x);
  return { word, measured, followed, details };
}
