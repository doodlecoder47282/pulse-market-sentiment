// The Majors model on the Crypto tab: a range for BTC, ETH, SOL and LTC at four horizons (1, 7, 30 and
// 90 days), the coin's link to Bitcoin (or, for Bitcoin, to the stock market), the "if Bitcoin ends high /
// low" what-if lines, and the recent highs and lows for the chart. Owner request 2026-12-07; audited the
// same day (docs/MASTER_FIX_LIST.md, "2026-12-07 Majors model audit").
//
// Everything here is arithmetic on daily bars, in words a reader can check:
//
//   one-day size   the root mean square of the daily log changes across the last 60 completed daily
//                  closes (59 changes). No average drift is subtracted and none is projected: the middle
//                  of every range is today's price. Refused under 30 closes.
//   horizon        size x sqrt(calendar days): crypto trades every day.
//   range          today's price x exp(+/- z x horizon size); z = 0.674 for the middle half, 1.2816 for
//                  the middle 80% (normal quantiles). Log scale, so a range never crosses zero.
//   link           ordinary least squares of the coin's daily log changes on the other series' changes,
//                  on dates both have a close, last 60 shared closes: slope, r-squared, n. Refused under
//                  30 changes.
//   what-if        coin x exp(slope x (+/- 0.674 x the other series' horizon size)): where the usual link
//                  puts the coin IF the other finishes at the top or bottom of its own middle half. Drawn
//                  only when the link is strong enough (the other series explains at least 10% of the
//                  coin's daily movement), steady (the slope in the first and the second half of the
//                  window has one sign, and the smaller is at least half the larger) and current (the
//                  newest shared close is at most 5 days behind the coin's). Otherwise the reason is said.
//   levels         highest high and lowest low of the last 7, 30 and 90 completed daily bars.
//
// The range is sized from past movement, not from option prices, and daily crypto changes have fatter
// tails than the normal curve these quantiles come from. Nothing here forecasts direction, and nothing is
// graded yet. Pure, no I/O.

import { fullDate } from "./fullDate";
import { etTimeLabel } from "./etTime";
import { etDate } from "./exchangeCalendar";

export type CoinSymbol = "BTC" | "ETH" | "SOL" | "LTC";
export const COINS: readonly CoinSymbol[] = ["BTC", "ETH", "SOL", "LTC"];
export const COIN_NAME: Record<CoinSymbol, string> = { BTC: "Bitcoin", ETH: "Ether", SOL: "Solana", LTC: "Litecoin" };

export const VOL_CLOSES = 60;
export const VOL_MIN_CLOSES = 30;
export const LINK_CLOSES = 60;
export const LINK_MIN_CHANGES = 30;
/** The what-if lines are drawn only when the other series explains at least this share of the coin's daily movement. */
export const LINK_MIN_R2 = 0.10;
/** ...and only when the smaller of the two half-window slopes is at least this share of the larger, with one sign. */
export const LINK_HALF_RATIO = 0.5;
/** ...and only when the newest shared close is at most this many days behind the coin's newest close (a long weekend is 4). */
export const LINK_MAX_LAG_DAYS = 5;
export const Z_HALF = 0.674;
export const Z_80 = 1.2816;
export const HORIZON_DAYS = [1, 7, 30, 90] as const;
export type HorizonDays = (typeof HORIZON_DAYS)[number];
export const LEVEL_DAYS = [7, 30, 90] as const;
/** The newest completed bar may be at most this many days behind today (UTC) before the model refuses. */
export const MAX_BAR_AGE_DAYS = 2;

const HORIZON_WORDS: Record<HorizonDays, { title: string; span: string; end: string }> = {
  1: { title: "Day", span: "day", end: "the day" },
  7: { title: "Week", span: "week", end: "the week" },
  30: { title: "Month", span: "month (30 days)", end: "the month" },
  90: { title: "3 months", span: "3 months (90 days)", end: "the 3 months" },
};

/** One daily bar. `date` is the UTC day the bar covers; high and low are null when the source gives closes only. */
export interface DailyCandle { date: string; open: number | null; high: number | null; low: number | null; close: number; volume: number | null }

/** Whether a string is a coin this model covers. */
export function isCoin(x: unknown): x is CoinSymbol {
  return typeof x === "string" && (COINS as readonly string[]).includes(x);
}

/** Dollars from $0.50 to $150,000: whole dollars with commas from 1,000 up, two decimals below. */
export function usd(x: number): string {
  if (!Number.isFinite(x)) return "n/a";
  // Rounded to cents first, so 999.996 reads $1,000 and not $1000.00.
  const a = Math.round(Math.abs(x) * 100) / 100, sign = x < 0 ? "-" : "";
  return a >= 1000 ? `${sign}$${Math.round(a).toLocaleString("en-US")}` : `${sign}$${a.toFixed(2)}`;
}

/** A change against a base as "+3.2%" / "-3.2%" / "0.0%". */
export function pctFrom(x: number, base: number): string {
  const v = Math.round((x / base - 1) * 1000) / 10;
  return v === 0 ? "0.0%" : `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}

const DAY_MS = 86_400_000;
const isIso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`));
const dayNumber = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
/** "2026-12-07" plus n days, as a date. */
export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Usable bars, one per date, oldest first. A bar without a positive close or a real date is dropped, never repaired. */
export function cleanCandles(candles: readonly DailyCandle[] | null | undefined): DailyCandle[] {
  const byDate = new Map<string, DailyCandle>();
  for (const c of candles ?? []) {
    if (!c || typeof c.date !== "string" || !isIso(c.date) || !(c.close > 0) || !Number.isFinite(c.close)) continue;
    byDate.set(c.date, c);
  }
  return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Daily log changes of a list of closes, oldest first. */
export function logReturns(closes: readonly number[]): number[] {
  const out: number[] = [];
  for (let k = 1; k < closes.length; k++) out.push(Math.log(closes[k] / closes[k - 1]));
  return out;
}

export interface RealizedVol {
  /** The size of one day's change, as a log change (0.025 is about 2.5%). */
  daily: number;
  /** Closes used, and the changes between them (closes - 1). */
  closes: number; changes: number;
  from: string; to: string;
  /** Calendar days inside the span that had no bar. */
  missingDays: number;
}

/**
 * The size of one day's change over the last `window` completed closes: the root mean square of the daily
 * log changes. Returns the reason instead when it cannot be measured.
 */
export function realizedVol(settled: readonly DailyCandle[], window: number = VOL_CLOSES): { vol: RealizedVol | null; why: string | null } {
  const used = settled.slice(-window);
  if (used.length < VOL_MIN_CLOSES) return { vol: null, why: `only ${used.length} completed daily ${used.length === 1 ? "close" : "closes"} came back; at least ${VOL_MIN_CLOSES} are needed to size the swings` };
  const r = logReturns(used.map((c) => c.close));
  const ss = r.reduce((a, b) => a + b * b, 0);
  const daily = Math.sqrt(ss / r.length);
  if (!(daily > 0) || !Number.isFinite(daily)) return { vol: null, why: `the last ${used.length} daily closes did not move, so no swing size can be read from them` };
  const from = used[0].date, to = used[used.length - 1].date;
  return { vol: { daily, closes: used.length, changes: r.length, from, to, missingDays: Math.max(0, dayNumber(to) - dayNumber(from) - (used.length - 1)) }, why: null };
}

export interface Link {
  /** The other series: "BTC" for the alts, the market fund's symbol for Bitcoin. */
  to: string;
  slope: number; r2: number;
  /** Daily changes used (shared closes - 1). */
  n: number;
  from: string; toDate: string;
  /** The other series' size of one CALENDAR day's change over the same window (its squared changes over the days the window spans). */
  otherDaily: number;
  /** The slope measured again on the first and on the second half of the window; null when a half did not move. */
  halves: { first: { slope: number; n: number }; second: { slope: number; n: number } } | null;
  /** Whether the what-if lines are drawn from this link, and the reason when they are not. */
  drawn: boolean;
  drawnWhy: string | null;
  line: string;
}

function olsSlope(x: readonly number[], y: readonly number[]): number | null {
  const n = x.length;
  if (n < 2) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0;
  for (let k = 0; k < n; k++) { sxx += (x[k] - mx) ** 2; sxy += (x[k] - mx) * (y[k] - my); }
  return sxx > 0 ? sxy / sxx : null;
}
const times = (v: number) => `${v.toFixed(1)}x`;
/** One phrase for what n counts, used wherever a link's count is written. */
const countWords = (unit: "days" | "sessions") => (unit === "sessions" ? "changes on days both trade" : "daily changes");

/**
 * The link between two dated series of closes, on dates both have, over the last `closes` shared closes.
 * A change runs from one shared date to the next, so a weekend the stock market skips is one change for
 * both series. Returns the reason instead when fewer than LINK_MIN_CHANGES changes are shared or either
 * series did not move.
 */
export function linkTo(
  coin: Readonly<Record<string, number>>, other: Readonly<Record<string, number>>,
  names: { coin: string; other: string; otherSymbol: string; /** A few words on what the other series is, said once. */ otherIs?: string; unit: "days" | "sessions" }, closes: number = LINK_CLOSES,
): { link: Link | null; why: string | null } {
  const mine = Object.keys(coin).filter((d) => isIso(d) && coin[d] > 0).sort();
  const days = mine.filter((d) => other[d] > 0).slice(-closes);
  const x: number[] = [], y: number[] = [];
  for (let k = 1; k < days.length; k++) {
    x.push(Math.log(other[days[k]] / other[days[k - 1]]));
    y.push(Math.log(coin[days[k]] / coin[days[k - 1]]));
  }
  const n = x.length;
  const shared = names.unit === "sessions" ? "days on which both have a close" : "shared daily closes";
  if (n < LINK_MIN_CHANGES) return { link: null, why: `only ${n} daily ${n === 1 ? "change" : "changes"} could be lined up between ${names.coin} and ${names.other} (${shared}); at least ${LINK_MIN_CHANGES} are needed` };
  // An old window is not today's link: the newest shared close must sit close to the coin's newest close.
  const lag = dayNumber(mine[mine.length - 1]) - dayNumber(days[days.length - 1]);
  if (lag > LINK_MAX_LAG_DAYS) return { link: null, why: `${names.other}'s daily closes stop at ${fullDate(days[days.length - 1])}, ${lag} days behind ${names.coin}'s; too old to tie the two together` };
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0, syy = 0, raw = 0;
  for (let k = 0; k < n; k++) { sxx += (x[k] - mx) ** 2; sxy += (x[k] - mx) * (y[k] - my); syy += (y[k] - my) ** 2; raw += x[k] * x[k]; }
  if (!(sxx > 0) || !(syy > 0)) return { link: null, why: `${!(sxx > 0) ? names.other : names.coin} did not move over the ${n} shared daily changes, so no link can be measured` };
  const slope = sxy / sxx, r2 = (sxy * sxy) / (sxx * syy);
  const from = days[0], toDate = days[days.length - 1];
  const span = Math.max(1, dayNumber(toDate) - dayNumber(from));
  const b = (Math.round(slope * 100) / 100).toFixed(2), share = Math.round(r2 * 100);
  const window = names.unit === "sessions"
    ? `Over the last ${n} changes between days on which both have a daily close (${fullDate(from)} to ${fullDate(toDate)}; stocks do not trade on weekends)`
    : `Over the last ${n} daily changes (${fullDate(from)} to ${fullDate(toDate)})`;
  // The same slope on each half of the window: a link that only one half shows is not drawn.
  const cut = Math.floor(n / 2);
  const s1 = olsSlope(x.slice(0, cut), y.slice(0, cut)), s2 = olsSlope(x.slice(cut), y.slice(cut));
  const halves = s1 != null && s2 != null ? { first: { slope: s1, n: cut }, second: { slope: s2, n: n - cut } } : null;
  const halfWords = halves ? `${times(halves.first.slope)} in the first ${halves.first.n} changes, ${times(halves.second.slope)} in the last ${halves.second.n}` : null;
  const steady = !!halves && halves.first.slope * halves.second.slope > 0
    && Math.min(Math.abs(halves.first.slope), Math.abs(halves.second.slope)) >= LINK_HALF_RATIO * Math.max(Math.abs(halves.first.slope), Math.abs(halves.second.slope));
  const count = `n = ${n} ${countWords(names.unit)}`;
  const drawnWhy = r2 < LINK_MIN_R2 ? `${names.other}'s moves lined up with only ${share}% of ${names.coin}'s daily movement (${count}), too little to draw a line from`
    : !halves ? `the link could not be checked on each half of the window (${count})`
    : !steady ? `the link did not hold steady: ${halfWords} (${count})`
    : null;
  // The fund's close is taken hours before the coin's day ends, which blurs the match between the two.
  const timing = names.unit === "sessions" ? ` ${names.other} closes at 4:00 PM Eastern and ${names.coin}'s day ends later (midnight UTC), so the measured link may be a little understated.` : "";
  return {
    link: {
      to: names.otherSymbol, slope, r2, n, from, toDate, otherDaily: Math.sqrt(raw / span), halves, drawn: drawnWhy == null, drawnWhy,
      line: `${window} ${names.coin} moved about ${b}% for each 1% in ${names.other}${names.otherIs ? ` (${names.otherIs})` : ""}, and ${names.other} accounted for about ${share}% of ${names.coin}'s day-to-day movement; the rest was its own.${halfWords ? ` Measured on each half of that window: ${halfWords}.` : ""}${timing}`,
    },
    why: null,
  };
}

export interface HorizonBand {
  days: HorizonDays;
  title: string;
  /** The ET date the horizon ends on. */
  date: string;
  q10: number; q25: number; q50: number; q75: number; q90: number;
  /** One sentence: the range at this horizon. */
  summary: string;
  /** The one-line read for the card: the range, then the nearest recent high above and low below today's price. */
  brief: string;
  /** The coin IF the linked series finishes at the top / bottom of its own middle half; null when no link is drawn. */
  strong: number | null; weak: number | null;
  /** The two figures above in words; null when no link is drawn. */
  pathLine: string | null;
}

/** The nearest marked level above and below a price (levels at one price already share a name). */
export function nearestLevels<T extends { price: number }>(levels: readonly T[], spot: number): { above: T | null; below: T | null } {
  let above: T | null = null, below: T | null = null;
  for (const l of levels) {
    if (l.price > spot && (!above || l.price < above.price)) above = l;
    if (l.price < spot && (!below || l.price > below.price)) below = l;
  }
  return { above, below };
}

/** "$46,527 to $50,918 by Dec 8, 2026. Above: 7-day high $61,435, outside the range. Below: ..." */
export function horizonBrief(h: { q10: number; q90: number; date: string }, levels: ReadonlyArray<{ name: string; price: number }>, spot: number): string {
  const { above, below } = nearestLevels(levels, spot);
  const where = (p: number) => (p >= h.q10 && p <= h.q90 ? "inside the range" : "outside the range");
  const up = above ? `Above: ${above.name} ${usd(above.price)}, ${where(above.price)}.` : "No recent high sits above today's price.";
  const down = below ? `Below: ${below.name} ${usd(below.price)}, ${where(below.price)}.` : "No recent low sits below today's price.";
  return `${usd(h.q10)} to ${usd(h.q90)} by ${fullDate(h.date)}. ${up} ${down}`;
}

export interface Level {
  key: string;
  name: string;
  side: "high" | "low";
  days: number;
  price: number;
  /** The UTC day of the bar that set it. */
  date: string;
  line: string;
}

/** The highest high and lowest low of the last 7, 30 and 90 completed bars (closes when the source gives no highs and lows). */
export function recentLevels(settled: readonly DailyCandle[]): { levels: Level[]; from: "daily highs and lows" | "daily closes"; skipped: number[] } {
  const last = settled.slice(-LEVEL_DAYS[LEVEL_DAYS.length - 1]);
  const hasRange = last.length > 0 && last.every((c) => c.high != null && c.low != null && c.high > 0 && c.low > 0 && c.high >= c.low);
  const from = hasRange ? "daily highs and lows" as const : "daily closes" as const;
  const levels: Level[] = [], skipped: number[] = [];
  for (const n of LEVEL_DAYS) {
    if (settled.length < n) { skipped.push(n); continue; }
    const bars = settled.slice(-n);
    let hi = bars[0], lo = bars[0];
    const top = (c: DailyCandle) => (hasRange ? (c.high as number) : c.close), bottom = (c: DailyCandle) => (hasRange ? (c.low as number) : c.close);
    // The most recent bar wins a tie, so the date shown is the last time the level was touched.
    for (const c of bars) { if (top(c) >= top(hi)) hi = c; if (bottom(c) <= bottom(lo)) lo = c; }
    levels.push({ key: `high${n}`, name: `${n}-day high`, side: "high", days: n, price: top(hi), date: hi.date, line: `${n}-day high: ${usd(top(hi))}, set on ${fullDate(hi.date)}.` });
    levels.push({ key: `low${n}`, name: `${n}-day low`, side: "low", days: n, price: bottom(lo), date: lo.date, line: `${n}-day low: ${usd(bottom(lo))}, set on ${fullDate(lo.date)}.` });
  }
  return { levels, from, skipped };
}

/** Levels that sit at one price share one label on the map: "7- and 30-day high". */
export function mapLevels(levels: readonly Level[]): Array<{ name: string; side: "high" | "low"; price: number }> {
  const out: Array<{ name: string; side: "high" | "low"; price: number; days: number[] }> = [];
  for (const l of levels) {
    const hit = out.find((o) => o.side === l.side && o.price === l.price);
    if (hit) hit.days.push(l.days); else out.push({ name: "", side: l.side, price: l.price, days: [l.days] });
  }
  return out.map((o) => {
    const d = o.days.slice().sort((a, b) => a - b);
    const list = d.length === 1 ? `${d[0]}-day` : `${d.slice(0, -1).map((x) => `${x}-`).join(", ")} and ${d[d.length - 1]}-day`;
    return { name: `${list} ${o.side}`, side: o.side, price: o.price };
  });
}

export interface MacroSeriesIn {
  id: string; label: string; unit: string;
  /** How old the newest reading may be before it is called old for this series. */
  maxAgeDays: number;
  /** Newest first. */
  readings: ReadonlyArray<{ date: string; value: number }>;
}
export interface MacroLine { id: string; label: string; state: "ok" | "old" | "unavailable"; text: string }
export const MACRO_READINGS = 5;

function macroValue(v: number, unit: string): string {
  if (unit === "%") return `${v.toFixed(2)}%`;
  if (unit === "USD millions") return v >= 1e6 ? `$${(v / 1e6).toFixed(2)} trillion` : `$${(v / 1e3).toFixed(1)} billion`;
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** One dated sentence per macro reading: the value, its date in full, and its direction over the last few readings. */
export function macroLines(series: readonly MacroSeriesIn[] | null | undefined, nowMs: number, count: number = MACRO_READINGS): MacroLine[] {
  return (series ?? []).map((s) => {
    const rows = s.readings.filter((r) => isIso(r.date) && Number.isFinite(r.value)).slice(0, count);
    if (!rows.length) return { id: s.id, label: s.label, state: "unavailable" as const, text: `${s.label}: not read (no value in the desk's store).` };
    const latest = rows[0], oldest = rows[rows.length - 1];
    const now = macroValue(latest.value, s.unit), then = macroValue(oldest.value, s.unit);
    const dir = rows.length < 2 ? "direction not read (one reading only)"
      : now === then ? `unchanged over the last ${rows.length} readings (${then} on ${fullDate(oldest.date)})`
      : `${latest.value > oldest.value ? "up" : "down"} from ${then} over the last ${rows.length} readings (since ${fullDate(oldest.date)})`;
    const old = dayNumber(utcDate(nowMs)) - dayNumber(latest.date) > s.maxAgeDays;
    return { id: s.id, label: s.label, state: old ? "old" as const : "ok" as const, text: `${s.label}: ${now}, as of ${fullDate(latest.date)}, ${dir}.${old ? " This reading is older than the series usually runs." : ""}` };
  });
}

export const MACRO_NOTE = "Context only. These readings feed neither the ranges nor the what-if lines, and carry no weight.";
/** The line under the "Majors" heading: what the section shows, without reading as a forecast. */
export const MAJORS_SUBTITLE = "The range each coin's own recent swings give over a day, a week, a month and 3 months.";

/** The link in one line for the card; the full sentence, with its dates, sits behind the tap. Says why when no link is drawn. */
export function linkSummary(link: (Pick<Link, "slope" | "r2" | "n"> & Partial<Pick<Link, "halves" | "drawn" | "drawnWhy">>) | null, other: string, why?: string | null, unit: "days" | "sessions" = "days"): string {
  if (!link) return `Link to ${other}: not shown (${why ?? "it could not be measured"}).`;
  const count = `n = ${link.n} ${countWords(unit)}`;
  if (link.drawn === false) return `${other} what-if not drawn: ${link.drawnWhy ?? "the link is too loose"}.`;
  const halves = link.halves ? `; ${times(link.halves.first.slope)} in the first ${link.halves.first.n}, ${times(link.halves.second.slope)} in the last ${link.halves.second.n}` : "";
  return `Moved about ${times(link.slope)} ${other} over these days. ${other}'s moves line up with about ${Math.round(link.r2 * 100)}% of its daily movement (${count}${halves}).`;
}

/**
 * What the card says about the age of its numbers, or null when they are fresh. A refresh that failed and a
 * read older than 15 minutes are both said, with the time of the read being shown.
 */
export const READ_OLD_MS = 15 * 60_000;
export function readNote(readAtMs: number | null | undefined, nowMs: number, refreshFailed: boolean): string | null {
  const at = readAtMs != null && Number.isFinite(readAtMs) ? `${etTimeLabel(readAtMs)}, ${fullDate(etDate(readAtMs))}` : null;
  if (refreshFailed) return at ? `Last refresh failed. Showing the ${at} read.` : "Last refresh failed. Showing the last read; its time is unknown.";
  if (readAtMs == null || !Number.isFinite(readAtMs)) return null;
  const age = nowMs - readAtMs;
  if (age <= READ_OLD_MS) return null;
  const mins = Math.round(age / 60_000);
  return `Old read: ${mins >= 120 ? `${Math.round(mins / 60)} hours` : `${mins} minutes`} old (${at}).`;
}
export const MACRO_UNAVAILABLE = "The macro readings could not be read just now; none is shown.";

export interface CoinModelInput {
  coin: CoinSymbol;
  /** The exchange the bars come from, as the reader should see it. */
  venue: string;
  candles: readonly DailyCandle[] | null;
  /** Why the coin's bars are missing, when they are. */
  candlesWhy?: string | null;
  /** Bitcoin's bars, for ETH, SOL and LTC. Not used for BTC. */
  btc?: readonly DailyCandle[] | null;
  /** When Bitcoin's bars were read; they are cached apart from the coin's, so the two reads can sit either side of midnight UTC. */
  btcReadAtMs?: number | null;
  btcWhy?: string | null;
  /** The stock market fund's settled closes by date, for BTC. Not used for the others. */
  market?: { symbol: string; description: string; closes: Readonly<Record<string, number>> } | null;
  marketWhy?: string | null;
  macro?: readonly MacroSeriesIn[] | null;
  nowMs: number;
  /** When the bars were read from the exchange. */
  readAtMs: number | null;
}

export interface CoinModel {
  state: "ok" | "unavailable";
  reason: string | null;
  coin: CoinSymbol; name: string;
  asOfMs: number;
  /** When the bars were read; the price is from that read. */
  readAtMs: number | null;
  source: string;
  spot: number | null;
  /** True when the price is the latest trade in today's unfinished bar; false when it is the last completed close. */
  spotIsLive: boolean;
  header: string | null;
  caveat: string;
  vol: RealizedVol | null;
  horizons: HorizonBand[];
  link: Link | null;
  /** Why no link is drawn, when none is. */
  linkWhy: string | null;
  /** The link in one line (or the reason it is not shown), for the card. */
  linkShort: string | null;
  /** What the paths are tied to, in words: "Bitcoin" or the market fund's symbol. */
  linkName: string;
  levels: Level[];
  levelsFrom: "daily highs and lows" | "daily closes" | null;
  levelsNote: string | null;
  volumeLine: string | null;
  macro: MacroLine[];
  macroNote: string;
  notes: string[];
}

const CAVEAT = (coin: string) => `Middle is today's price: no direction assumed. Ranges come from ${coin}'s recent swings, not option prices, and are not a forecast. Large days come more often than this range allows, so it can break more often than the 1 in 5 it assumes. This desk has not yet counted how often.`;

function closesByDate(bars: readonly DailyCandle[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of bars) out[c.date] = c.close;
  return out;
}

function volumeLine(coin: CoinSymbol, venue: string, settled: readonly DailyCandle[]): string | null {
  const last30 = settled.slice(-30);
  const latest = last30[last30.length - 1];
  if (last30.length < 30 || !latest || !last30.every((c) => c.volume != null && c.volume >= 0)) return null;
  const avg = last30.reduce((a, c) => a + (c.volume as number), 0) / last30.length;
  const f = (v: number) => (v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2));
  return `Volume on ${venue}: ${f(latest.volume as number)} ${coin} changed hands on ${fullDate(latest.date)}, against an average of ${f(avg)} a day over the last 30 completed days.`;
}

/** The whole model for one coin, with every sentence. Never throws: what cannot be read is said. */
export function buildCoinModel(i: CoinModelInput): CoinModel {
  const coin = i.coin, name = COIN_NAME[coin];
  const linkName = coin === "BTC" ? (i.market?.symbol ?? "the stock market") : "Bitcoin";
  const macro = macroLines(i.macro, i.nowMs);
  const base: CoinModel = {
    state: "unavailable", reason: null, coin, name, asOfMs: i.nowMs, readAtMs: i.readAtMs,
    source: `${i.venue} daily bars, ${coin}-USD`,
    spot: null, spotIsLive: false, header: null, caveat: CAVEAT(coin), vol: null, horizons: [],
    link: null, linkWhy: null, linkShort: null, linkName, levels: [], levelsFrom: null, levelsNote: null, volumeLine: null,
    macro, macroNote: macro.length ? MACRO_NOTE : MACRO_UNAVAILABLE, notes: [],
  };
  const off = (reason: string): CoinModel => ({ ...base, reason });

  const all = cleanCandles(i.candles);
  if (!all.length) return off(i.candlesWhy ? `${coin}'s daily history did not come back from ${i.venue} just now (${i.candlesWhy})` : `${coin}'s daily history did not come back from ${i.venue} just now`);
  const today = utcDate(i.nowMs);
  // A bar is complete only if its day had ended when the bars were READ. A read from just before midnight
  // UTC that is served just after it still holds that day's unfinished bar, and it is treated as unfinished.
  const readDay = utcDate(Math.min(i.nowMs, i.readAtMs ?? i.nowMs));
  const settled = all.filter((c) => c.date < readDay);
  const live = all.find((c) => c.date === readDay) ?? null;
  const newest = settled[settled.length - 1];
  if (!newest) return off(`no completed daily bar for ${coin} came back from ${i.venue}`);
  if (dayNumber(today) - dayNumber(newest.date) > MAX_BAR_AGE_DAYS) return off(`the newest completed daily bar for ${coin} is from ${fullDate(newest.date)}, too old to project from`);
  const { vol, why } = realizedVol(settled);
  if (!vol) return off(why as string);

  const spot = live ? live.close : newest.close;
  const readAt = i.readAtMs ?? i.nowMs;
  const volPct = (vol.daily * 100).toFixed(1);
  const window = `over the last ${vol.closes} completed daily closes (${vol.changes} changes, ${fullDate(vol.from)} to ${fullDate(vol.to)}${vol.missingDays ? `; ${vol.missingDays} ${vol.missingDays === 1 ? "day" : "days"} in that span had no bar` : ""})`;
  const header = live
    ? `${coin} ${usd(spot)} on ${i.venue}, read ${etTimeLabel(readAt)}, ${fullDate(etDate(readAt))}. A usual day moved it ${volPct}% ${window}.`
    : `${coin} closed at ${usd(spot)} on ${fullDate(newest.date)} (${i.venue}). Today's unfinished bar did not come back. A usual day moved it ${volPct}% ${window}.`;

  // The link: the alts to Bitcoin, Bitcoin to the stock market fund.
  let link: Link | null = null, linkWhy: string | null = null;
  const mine = closesByDate(settled);
  if (coin === "BTC") {
    if (!i.market) linkWhy = i.marketWhy ?? "the stock market's daily closes could not be read just now";
    else {
      const r = linkTo(mine, i.market.closes, { coin, other: i.market.symbol, otherSymbol: i.market.symbol, otherIs: i.market.description, unit: "sessions" });
      link = r.link; linkWhy = r.why;
    }
  } else {
    // Bitcoin's bars are complete only up to the day THEY were read on, which can be the day before the coin's read.
    const btcReadDay = utcDate(Math.min(i.nowMs, i.btcReadAtMs ?? i.readAtMs ?? i.nowMs));
    const btcDone = btcReadDay < readDay ? btcReadDay : readDay;
    const btc = cleanCandles(i.btc).filter((c) => c.date < btcDone);
    if (!btc.length) linkWhy = i.btcWhy ? `Bitcoin's daily history did not come back just now (${i.btcWhy})` : "Bitcoin's daily history did not come back just now";
    else {
      const r = linkTo(mine, closesByDate(btc), { coin, other: "Bitcoin", otherSymbol: "BTC", unit: "days" });
      link = r.link; linkWhy = r.why;
    }
  }

  const todayEt = etDate(i.nowMs);
  const other = coin === "BTC" ? linkName : "Bitcoin";
  const lv = recentLevels(settled);
  const marks = mapLevels(lv.levels);
  const drawn = link && link.drawn ? link : null;
  const horizons: HorizonBand[] = HORIZON_DAYS.map((days) => {
    const w = HORIZON_WORDS[days], s = vol.daily * Math.sqrt(days), date = addDays(todayEt, days);
    const at = (z: number) => spot * Math.exp(z * s);
    const b = { q10: at(-Z_80), q25: at(-Z_HALF), q50: spot, q75: at(Z_HALF), q90: at(Z_80) };
    let strong: number | null = null, weak: number | null = null, pathLine: string | null = null;
    if (drawn) {
      const move = drawn.slope * Z_HALF * drawn.otherDaily * Math.sqrt(days);
      strong = spot * Math.exp(move); weak = spot * Math.exp(-move);
      pathLine = `If ${other} ends ${w.end} at the top of its own middle half, ${coin}'s usual link puts it near ${usd(strong)} (${pctFrom(strong, spot)}); at the bottom, near ${usd(weak)} (${pctFrom(weak, spot)}). A what-if from ${drawn.n} daily changes, not a forecast.`;
    }
    return {
      days, title: w.title, date, ...b, strong, weak, pathLine, brief: horizonBrief({ q10: b.q10, q90: b.q90, date }, marks, spot),
      summary: `Over the next ${w.span}, to ${fullDate(date)}, ${coin}'s own swings put it between ${usd(b.q10)} and ${usd(b.q90)} (the middle 80%; middle half ${usd(b.q25)} to ${usd(b.q75)}).`,
    };
  });

  const levelsNote = `The highs and lows are from ${lv.from}, over the last 7, 30 and 90 completed days through ${fullDate(newest.date)}${lv.skipped.length ? ` (not shown for ${lv.skipped.join(" and ")} days: too few bars came back)` : ""}.`;

  const pathNote = drawn
    ? `Each "if ${other} ends high / low" figure is a what-if, not a forecast: it is where ${coin}'s usual link (the ${drawn.n} daily changes above) would put it IF ${other} ends at the top or the bottom of its own middle half, sized the same way from ${other}'s own swings${coin === "BTC" ? ", counted per calendar day so weekends are included; Bitcoin's daily bar ends at midnight UTC, three or four hours after the stock market's 4 PM ET close, so the two closes are not taken at the same moment" : ""}. It does not say that outcome is likely, and ${coin}'s own news moves it off the line by the part ${other} does not explain (${100 - Math.round(drawn.r2 * 100)}% of its day-to-day movement over those ${drawn.n} changes). The line is drawn only when ${other} explains at least ${Math.round(LINK_MIN_R2 * 100)}% of ${coin}'s daily movement and the link reads the same way on each half of the window (one sign, the smaller at least half the larger).`
    : `No "if ${other} ends high / low" figure is shown: ${link ? link.drawnWhy : linkWhy ?? "the link could not be measured"}.`;
  const notes = [
    `How the range is worked out: the size of ${coin}'s one-day change is read from its last ${vol.closes} completed daily closes on ${i.venue} (each day's percentage change is squared, the ${vol.changes} squares are averaged, and the square root is taken: ${volPct}%). For a longer horizon that size is multiplied by the square root of the number of calendar days, because crypto trades every day. The middle half is 0.674 of that size either side of today's price and the middle 80% is 1.2816, measured in percentage terms, so a range never goes below zero.`,
    `What it leaves out: the range uses ${coin}'s own daily closes and nothing else (not ${coin === "BTC" ? "the stock market" : "Bitcoin"}, not the macro readings, not option prices), so it knows nothing about events ahead. It assumes the days ahead swing like the last ${vol.closes} did and that changes follow a bell curve. In crypto, large one-day moves happen more often than a bell curve allows, so the price ends outside these ranges more often than "middle 80%" suggests. No direction is forecast: the middle of every range is today's price.`,
    pathNote,
    `${levelsNote} Today's unfinished day is not counted, so a price can sit past a level it has already crossed today. They are reference marks, not turning points this desk has tested.`,
    `A daily bar here runs from midnight to midnight UTC (7 PM ET in winter, 8 PM ET in summer). Prices are in US dollars from one exchange, ${i.venue}.`,
    "Not graded yet: unlike the stock projections, these ranges are not saved and checked against what happened, so there is no record of how often they held.",
  ];

  return {
    ...base, state: "ok", reason: null, spot, spotIsLive: live != null, header, vol, horizons,
    link, linkWhy, linkShort: linkSummary(link, other, linkWhy, coin === "BTC" ? "sessions" : "days"), levels: lv.levels, levelsFrom: lv.from, levelsNote, volumeLine: volumeLine(coin, i.venue, settled), notes,
  };
}
