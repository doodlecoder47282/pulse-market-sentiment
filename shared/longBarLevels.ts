// shared/longBarLevels.ts
//
// Prior-quarter and prior-year levels from finished daily bars (R-O7: past levels "from days to weeks to months to years").
// The day, week and month are the level board's (shared/levelBoard.ts); these are the two longer periods no tab had. They
// are chart levels from past bars: high, low, close and the classic pivot, under their own names, never called a ceiling
// or a floor, with no record of their own. A period is used only when its bars are whole; else it says why. Pure.
import { floorPivots, tradingDaysBetween, type PivotDayBar } from "./floorPivots";
import { fullDate } from "./fullDate";

export type LongPeriod = "quarter" | "year";
export interface LongLevel { name: string; price: number }
export interface LongPeriodRead { period: LongPeriod; /** "Prior quarter, Jul 1, 2026 to Sep 30, 2026" */ title: string; from: string; to: string; levels: LongLevel[]; /** Why there are none. */ reason: string | null; sessions: number }

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** The exchange calendar's holiday table starts here; an older period is checked for gaps instead of day by day. */
const TABLE_FROM = "2026-01-01";
/** The longest ordinary break between two sessions is four days (a holiday beside a weekend). */
const MAX_GAP_DAYS = 5;
/** The fewest sessions a whole period has had. */
const LEAST: Record<LongPeriod, number> = { quarter: 60, year: 249 };

/** The calendar quarter or year before the one `today` is in: its first and last day. */
export function longSpan(period: LongPeriod, today: string): [string, string] {
  const y = +today.slice(0, 4), q = Math.floor((+today.slice(5, 7) - 1) / 3);
  if (period === "year") return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  const s = Date.UTC(y, q * 3 - 3, 1, 12), e = Date.UTC(y, q * 3, 0, 12);
  return [iso(s), iso(e)];
}

export function longPeriodRead(period: LongPeriod, bars: readonly PivotDayBar[], today: string): LongPeriodRead {
  const [from, to] = longSpan(period, today), word = period === "year" ? "Prior year" : "Prior quarter", title = `${word}, ${fullDate(from)} to ${fullDate(to)}`;
  const none = (reason: string, sessions = 0): LongPeriodRead => ({ period, title, from, to, levels: [], reason, sessions });
  const byDay = new Map(bars.filter((b) => [b.high, b.low, b.close].every((x) => Number.isFinite(x) && x > 0) && b.high >= b.low && b.date >= from && b.date <= to).map((b) => [b.date, b]));
  const xs = [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!xs.length) return none("no daily bar was read for it");
  if (from >= TABLE_FROM) {
    const missing = tradingDaysBetween(from, to).filter((d) => !byDay.has(d));
    if (missing.length) return none(`${missing.length} of its sessions ${missing.length === 1 ? "has" : "have"} no daily bar, the first ${fullDate(missing[0])}`, xs.length);
  } else {
    const days = [from, ...xs.map((b) => b.date), to], gap = days.findIndex((d, i) => i > 0 && (ms(d) - ms(days[i - 1])) / DAY > MAX_GAP_DAYS);
    if (gap > 0) return none(`its daily bars have a gap from ${fullDate(days[gap - 1])} to ${fullDate(days[gap])}`, xs.length);
    if (xs.length < LEAST[period]) return none(`only ${xs.length} of its daily bars were read`, xs.length);
  }
  const high = Math.max(...xs.map((b) => b.high)), low = Math.min(...xs.map((b) => b.low)), close = xs[xs.length - 1].close, w = word.toLowerCase().replace(" ", "-");
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const levels = [{ name: cap(`${w} high`), price: high }, { name: cap(`${w} pivot`), price: floorPivots(high, low, close).p }, { name: cap(`${w} close`), price: close }, { name: cap(`${w} low`), price: low }].sort((a, b) => b.price - a.price);
  return { period, title, from, to, levels, reason: null, sessions: xs.length };
}
/** The two periods, quarter first. */
export const longPeriods = (bars: readonly PivotDayBar[], today: string): LongPeriodRead[] => (["quarter", "year"] as const).map((p) => longPeriodRead(p, bars, today));
export const LONG_NOTE = "From Schwab's finished daily bars. The pivot is the average of the period's high, low and close. No record is kept of these levels.";
